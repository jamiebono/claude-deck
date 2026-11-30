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

	async draw() {
		for (const action of this.actions) {
			if (action.isKey()) await action.setImage(this.render(latest));
		}
	}

	async onWillAppear(ev) {
		if (ev.action.isKey()) await ev.action.setImage(this.render(latest));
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

/** Session Context keys: each draws its own face from the ContextKey, in its own view. */
class ContextAction extends StatKey {
	contextKey = new ContextKey();
	views = new Map(); // action id → view setting

	constructor(manifestId) {
		super(manifestId, null);
	}

	async draw() {
		for (const action of this.actions) {
			if (action.isKey()) await action.setImage(this.contextKey.face(this.views.get(action.id)));
		}
	}

	async onWillAppear(ev) {
		this.views.set(ev.action.id, ev.payload.settings?.view);
		if (ev.action.isKey()) await ev.action.setImage(this.contextKey.face(this.views.get(ev.action.id)));
		ensureTimer();
	}

	onWillDisappear(ev) {
		this.views.delete(ev.action.id);
		super.onWillDisappear(ev);
	}
}

const context = new ContextAction("com.jamiebono.claude-deck.context");
const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	context,
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
		latest = await reader.read();
		context.contextKey.update(latest);
		await Promise.all(keys.map((k) => k.draw()));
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
