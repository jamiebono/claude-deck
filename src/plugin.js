import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { TranscriptReader } from "./stats.js";
import { renderContext, renderToday, renderWindow } from "./render.js";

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

const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	new StatKey("com.jamiebono.claude-deck.context", renderContext),
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
		latest = await reader.read();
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
