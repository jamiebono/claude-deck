import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { TranscriptReader } from "./stats.js";
import { renderToday, renderWindow } from "./render.js";
import { ContextKey } from "./context-key.js";
import { UsageKey, shownLimit } from "./usage-key.js";
import { UsageReader } from "./usage-reader.js";
import { launchClaude } from "./claude.js";

const REFRESH_MS = 15_000;
const reader = new TranscriptReader();
let latest = null;
let timer = null;
let busy = false;

/**
 * A key that redraws itself from the latest stats; pressing it forces a refresh.
 * `render(stats, settings)` gets that key's own settings, so keys can differ.
 */
class StatKey extends SingletonAction {
	/** Each visible key's settings, by action ID. */
	#settings = new Map();

	constructor(manifestId, render) {
		super();
		this.manifestId = manifestId;
		this.render = render;
	}

	/** The image for one of this action's keys. */
	image(action) {
		return this.render(latest, this.#settings.get(action.id) ?? {});
	}

	async draw() {
		for (const action of this.actions) {
			if (action.isKey()) await action.setImage(this.image(action));
		}
	}

	/** Whether any of this action's keys is on the deck right now. */
	get visible() {
		return [...this.actions].length > 0;
	}

	/** Flashes the Stream Deck alert on this action's keys: all of them, or those whose settings `match`. */
	async alert(match = () => true) {
		for (const action of this.actions) {
			if (action.isKey() && match(this.#settings.get(action.id) ?? {})) await action.showAlert();
		}
	}

	/** Remembers the key's settings and draws it with them. */
	async #show(ev) {
		this.#settings.set(ev.action.id, ev.payload.settings ?? {});
		if (ev.action.isKey()) await ev.action.setImage(this.image(ev.action));
	}

	async onWillAppear(ev) {
		await this.#show(ev);
		ensureTimer();
	}

	/** Settings changed in the Property Inspector: redraw that key now, not at the next refresh. */
	async onDidReceiveSettings(ev) {
		await this.#show(ev);
	}

	onWillDisappear(ev) {
		this.#settings.delete(ev.action.id);
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopTimerIfHidden, 0);
	}

	async onKeyDown(ev) {
		await refresh();
		await ev.action.showOk();
	}
}

/**
 * The Usage Left action. Its figures come from Claude Code, not from the
 * transcripts, so it reads them on its own schedule (ADR 0004).
 */
class UsageAction extends StatKey {
	/** The IDs of the Usage Left keys on the deck right now. */
	#shown = new Set();

	/** The first key to come into view asks for fresh figures; later ones read only if a read is due. */
	async onWillAppear(ev) {
		const first = this.#shown.size === 0;
		this.#shown.add(ev.action.id);
		await super.onWillAppear(ev);
		await readUsage({ forced: first });
	}

	onWillDisappear(ev) {
		this.#shown.delete(ev.action.id);
		super.onWillDisappear(ev);
	}

	/** A press asks for fresh figures before the usual refresh. */
	async onKeyDown(ev) {
		await readUsage({ forced: true });
		await super.onKeyDown(ev);
	}

	onPropertyInspectorDidAppear() {
		return sendUsageStatus();
	}
}

const usageReader = new UsageReader({ launch: launchClaude });
const usageKey = new UsageKey();
const usageAction = new UsageAction("com.jamiebono.claude-deck.usage", (_, settings) => usageKey.face(settings));
let loggedFailure = null;

/**
 * Gets usage left from Claude Code if a read is due (or allowed, when a key
 * press forces one), then redraws the Usage Left keys and flashes those whose
 * limit just ran low.
 */
async function readUsage({ forced = false } = {}) {
	try {
		await (forced ? usageReader.force() : usageReader.poll());
		if (usageReader.failure !== loggedFailure) {
			loggedFailure = usageReader.failure;
			streamDeck.logger.info(loggedFailure ? `usage read failed: ${loggedFailure}` : "usage read ok");
		}
		const { alerts } = usageKey.update(usageReader.latest);
		await Promise.all([
			usageAction.draw(),
			alerts.length > 0 && usageAction.alert((settings) => alerts.includes(shownLimit(settings))),
			sendUsageStatus(),
		]);
	} catch (err) {
		streamDeck.logger.error(`usage read failed: ${err?.stack ?? err}`);
	}
}

/** Tells an open Usage Left settings page why the latest read failed, if it did. */
async function sendUsageStatus() {
	if (streamDeck.ui.action?.manifestId !== usageAction.manifestId) return;
	await streamDeck.ui.sendToPropertyInspector({ failure: usageReader.failure });
}

const contextKey = new ContextKey();
const contextAction = new StatKey("com.jamiebono.claude-deck.context", (_, settings) => contextKey.face(settings));
const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	contextAction,
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
	usageAction,
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
		// Not awaited: starting Claude Code takes seconds, and the other keys shouldn't wait for it.
		if (usageAction.visible) readUsage();
		latest = await reader.read();
		const { alert: leftSmartZone } = contextKey.update(latest);
		// Alert alongside the draws so a failed draw can't swallow the one-off alert.
		await Promise.all([...keys.map((k) => k.draw()), leftSmartZone && contextAction.alert()]);
	} catch (err) {
		streamDeck.logger.error(`refresh failed: ${err?.stack ?? err}`);
	} finally {
		busy = false;
	}
}

function ensureTimer() {
	if (timer) return;
	timer = setInterval(refresh, REFRESH_MS);
	refresh();
}

function stopTimerIfHidden() {
	const visible = keys.some((k) => k.visible);
	if (!visible && timer) {
		clearInterval(timer);
		timer = null;
	}
}

for (const k of keys) streamDeck.actions.registerAction(k);
streamDeck.connect();
