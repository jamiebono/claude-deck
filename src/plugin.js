import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { TranscriptReader } from "./stats.js";
import { renderToday, renderWindow } from "./render.js";
import { ContextKey } from "./context-key.js";
import { UsageKey, shownLimit } from "./usage-key.js";
import { UsageReader } from "./usage-reader.js";
import { launchClaude, listAgents } from "./claude.js";
import { MAX_SLOTS, SessionBoard } from "./session-board.js";
import { sessionStatusFace } from "./session-status-key.js";
import { parseAgents } from "./agents.js";
import { HealthKey } from "./health-key.js";
import { HealthReader } from "./health-reader.js";
import { STATUS_PAGE_URL, fetchServiceStatus } from "./service-status.js";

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

	/** The settings of every visible key of this action. */
	get allSettings() {
		return [...this.#settings.values()];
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

/** The slot a Session Status key shows: its setting, or slot 1. */
const slotOf = (settings) => Number(settings?.slot) || 1;

/** How often Claude Code's list of live sessions is read while a Session Status key is visible. */
const AGENTS_POLL_MS = 2_000;

/**
 * The Session Status action. Claude Code's list of live sessions and the
 * transcripts' context feed one SessionBoard; each key draws its slot (ADR 0006).
 */
class SessionStatusAction extends StatKey {
	#pollTimer = null;
	#polling = false;
	#loggedFailure = null;

	/**
	 * A key with no slot yet, or with a slot another key already shows, takes
	 * the lowest one no other key shows. Then polling starts.
	 */
	async onWillAppear(ev) {
		const settings = ev.payload.settings ?? {};
		const taken = new Set(this.allSettings.map(slotOf));
		if (!settings.slot || taken.has(slotOf(settings))) {
			let slot = 1;
			while (taken.has(slot) && slot < MAX_SLOTS) slot++;
			ev.payload.settings = { ...settings, slot };
			await ev.action.setSettings(ev.payload.settings);
		}
		await super.onWillAppear(ev);
		this.#startPolling();
	}

	onWillDisappear(ev) {
		super.onWillDisappear(ev);
		setTimeout(() => {
			if (!this.visible) this.#stopPolling();
		}, 0);
	}

	/** A press marks a Done or Needs you session in that slot as seen, then refreshes. */
	async onKeyDown(ev) {
		board.acknowledge(slotOf(ev.payload.settings));
		await drawSessions();
		await super.onKeyDown(ev);
	}

	#startPolling() {
		if (this.#polling) return;
		this.#polling = true;
		this.#poll();
	}

	#stopPolling() {
		this.#polling = false;
		clearTimeout(this.#pollTimer);
		this.#pollTimer = null;
	}

	/** Reads the live sessions, redraws, and schedules the next read once this one is done. */
	async #poll() {
		try {
			const agents = parseAgents(await listAgents());
			board.track(agents, Date.now());
			if (latest) board.observe(latest.sessions);
			await drawSessions();
			this.#logFailure(null);
		} catch (err) {
			// A failed read keeps the last known sessions rather than ending them all.
			this.#logFailure(err?.code ?? err?.message ?? String(err));
		}
		if (this.#polling) this.#pollTimer = setTimeout(() => this.#poll(), AGENTS_POLL_MS);
	}

	/** Logs when listing sessions starts or stops failing, not on every poll. */
	#logFailure(failure) {
		if (failure === this.#loggedFailure) return;
		this.#loggedFailure = failure;
		streamDeck.logger.info(failure ? `listing sessions failed: ${failure}` : "listing sessions ok");
	}
}

const board = new SessionBoard();
/** The board's latest snapshot, which every Session Status key draws from. */
let sessions = { slots: [], alerts: [] };
/** How often a Needs you key switches between its lit and normal frame. */
const BLINK_MS = 600;
let blinkTimer = null;
let blinkOn = false;

/** Blinks while some slot needs you and hasn't been pressed; stops as soon as none does. */
function updateBlinking() {
	const needed = sessions.slots.some((v) => v.status === "needs-you" && !v.seen);
	if (needed && !blinkTimer) {
		blinkTimer = setInterval(() => {
			blinkOn = !blinkOn;
			sessionAction.draw().catch(() => {});
		}, BLINK_MS);
	} else if (!needed && blinkTimer) {
		clearInterval(blinkTimer);
		blinkTimer = null;
		blinkOn = false;
	}
}
const sessionAction = new SessionStatusAction("com.jamiebono.claude-deck.session-status", (_, settings) => {
	const slot = slotOf(settings);
	return sessionStatusFace(
		sessions.slots.find((v) => v.slot === slot),
		slot,
		Date.now(),
		{ blink: blinkOn },
	);
});

/** Takes a fresh snapshot, redraws the Session Status keys and flashes the slots that need it. */
async function drawSessions() {
	try {
		sessions = board.snapshot(Date.now());
		updateBlinking();
		const { alerts } = sessions;
		await Promise.all([
			sessionAction.draw(),
			alerts.length > 0 && sessionAction.alert((settings) => alerts.includes(slotOf(settings))),
		]);
	} catch (err) {
		streamDeck.logger.error(`session draw failed: ${err?.stack ?? err}`);
	}
}

/**
 * The Service Health action. Its status comes from Anthropic's public status
 * page, read on its own schedule (ADR 0008).
 */
class HealthAction extends StatKey {
	/** The IDs of the Service Health keys on the deck right now. */
	#shown = new Set();

	/** The first key to come into view asks for a fresh status; later ones read only if a read is due. */
	async onWillAppear(ev) {
		const first = this.#shown.size === 0;
		this.#shown.add(ev.action.id);
		await super.onWillAppear(ev);
		await readHealth({ forced: first });
	}

	onWillDisappear(ev) {
		this.#shown.delete(ev.action.id);
		super.onWillDisappear(ev);
	}

	/** A press opens the status page in the browser and asks for a fresh status. */
	async onKeyDown(ev) {
		streamDeck.system.openUrl(STATUS_PAGE_URL).catch((err) => streamDeck.logger.error(`opening the status page failed: ${err}`));
		await readHealth({ forced: true });
		await super.onKeyDown(ev);
	}
}

const healthReader = new HealthReader({ fetchStatus: fetchServiceStatus });
const healthKey = new HealthKey();
const healthAction = new HealthAction("com.jamiebono.claude-deck.service-health", () => healthKey.face());
let loggedHealthFailure = null;

/**
 * Reads the status page if a read is due (or allowed, when a press or a first
 * key forces one), then redraws the Service Health keys and flashes them if
 * an incident just began.
 */
async function readHealth({ forced = false } = {}) {
	try {
		await (forced ? healthReader.force() : healthReader.poll());
		if (healthReader.failure !== loggedHealthFailure) {
			loggedHealthFailure = healthReader.failure;
			streamDeck.logger.info(loggedHealthFailure ? `status page read failed: ${loggedHealthFailure}` : "status page read ok");
		}
		const { alert } = healthKey.update(healthReader.latest, { failed: healthReader.failure !== null });
		await Promise.all([healthAction.draw(), alert && healthAction.alert()]);
	} catch (err) {
		streamDeck.logger.error(`status page read failed: ${err?.stack ?? err}`);
	}
}

const contextKey = new ContextKey();
const contextAction = new StatKey("com.jamiebono.claude-deck.context", (_, settings) => contextKey.face(settings));
const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	contextAction,
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
	usageAction,
	sessionAction,
	healthAction,
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
		// Not awaited: starting Claude Code takes seconds, and the other keys shouldn't wait for it.
		if (usageAction.visible) readUsage();
		if (healthAction.visible) readHealth();
		latest = await reader.read();
		const { alert: leftSmartZone } = contextKey.update(latest);
		board.observe(latest.sessions);
		// Alert alongside the draws so a failed draw can't swallow the one-off alert.
		await Promise.all([
			...keys.filter((k) => k !== sessionAction).map((k) => k.draw()),
			drawSessions(),
			leftSmartZone && contextAction.alert(),
		]);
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
