import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { TranscriptReader } from "./stats.js";
import { renderToday, renderWindow } from "./render.js";
import { ContextKey } from "./context-key.js";

const REFRESH_MS = 15_000;
const reader = new TranscriptReader();
let latest = null;
let timer = null;
let busy = false;

/** A key that redraws itself from the latest stats; pressing it forces a refresh. */
class StatKey extends SingletonAction {
	constructor(manifestId, render) {
		super();
		this.manifestId = manifestId;
		this.render = render;
	}

	/** The image for one of this action's keys. */
	image() {
		return this.render(latest);
	}

	async draw() {
		for (const action of this.actions) {
			if (action.isKey()) await action.setImage(this.image(action));
		}
	}

	/** Flashes the Stream Deck alert on every key of this action. */
	async alert() {
		for (const action of this.actions) {
			if (action.isKey()) await action.showAlert();
		}
	}

	async onWillAppear(ev) {
		if (ev.action.isKey()) await ev.action.setImage(this.image(ev.action));
		ensureTimer();
	}

	onWillDisappear() {
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopTimerIfHidden, 0);
	}

	async onKeyDown(ev) {
		await refresh();
		await ev.action.showOk();
	}
}

const contextKey = new ContextKey();
const contextAction = new StatKey("com.jamiebono.claude-deck.context", () => contextKey.face());
const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	contextAction,
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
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
	const visible = keys.some((k) => [...k.actions].length > 0);
	if (!visible && timer) {
		clearInterval(timer);
		timer = null;
	}
}

for (const k of keys) streamDeck.actions.registerAction(k);
streamDeck.connect();
