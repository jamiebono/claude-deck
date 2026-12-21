import streamDeck, { SingletonAction } from "@elgato/streamdeck";
import { TranscriptReader } from "./stats.js";
import { renderToday, renderWindow } from "./render.js";
import { ContextKey, followedSlot } from "./context-key.js";
import { UsageKey, shownLimit } from "./usage-key.js";
import { UsageReader } from "./usage-reader.js";
import { launchClaude, listAgents } from "./claude.js";
import { MAX_SLOTS, SessionBoard } from "./session-board.js";
import { sessionHoldFace, sessionStatusFace } from "./session-status-key.js";
import { parseAgents } from "./agents.js";
import { ApprovalQueue } from "./approval-queue.js";
import { ApprovalListener } from "./approval-listener.js";
import { APPROVAL_PORT, HookSettings } from "./hook-settings.js";
import { HOLD_MS, KeyHold } from "./key-hold.js";
import { approveFace, denyFace, pendingFace } from "./approval-keys.js";
import { HealthKey } from "./health-key.js";
import { AttentionKey } from "./attention-key.js";
import { HealthReader } from "./health-reader.js";
import { STATUS_PAGE_URL, fetchServiceStatus } from "./service-status.js";
import { WHAT_NEXT, askMattFace, holdTyping, tapTyping } from "./ask-matt-key.js";
import { typeText } from "./typing.js";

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

	/** Redraws this action's keys: all of them, or those whose settings `match`. */
	async draw(match = () => true) {
		for (const action of this.actions) {
			if (action.isKey() && match(this.#settings.get(action.id) ?? {})) await action.setImage(this.image(action));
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
			drawAttention(),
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

/**
 * How often Claude Code's list of live sessions is read while a Session
 * Status, Pending, Approve or Deny key is visible, or a Session Context key
 * follows a slot.
 */
const AGENTS_POLL_MS = 2_000;
let agentsTimer = null;
let agentsPolling = false;
let loggedAgentsFailure = null;

/** Starts reading the live sessions every AGENTS_POLL_MS, if it isn't already. */
function startAgentsPolling() {
	if (agentsPolling) return;
	agentsPolling = true;
	pollAgents();
}

/** Stops reading the live sessions once no key that needs them is visible. */
function stopAgentsPollingIfHidden() {
	if (sessionAction.visible || approvalKeysVisible() || contextAction.followsSlot || attentionAction.visible) return;
	agentsPolling = false;
	clearTimeout(agentsTimer);
	agentsTimer = null;
}

/**
 * Reads the live sessions into the Session Status board and the approval
 * queue, redraws, and schedules the next read once this one is done.
 */
async function pollAgents() {
	try {
		const readAt = Date.now();
		const agents = parseAgents(await listAgents());
		board.track(agents, readAt);
		heldPrompts.track(agents, readAt);
		if (latest) board.observe(latest.sessions);
		await drawSessions();
		// The Pending key's slot comes from the fresh snapshot.
		if (approvalKeysVisible()) await (readAt - hookCheckedAt >= REFRESH_MS ? refreshApprovalStatus() : drawApprovals());
		logAgentsFailure(null);
	} catch (err) {
		// A failed read keeps the last known sessions rather than ending them all.
		logAgentsFailure(err?.code ?? err?.message ?? String(err));
	}
	if (agentsPolling) agentsTimer = setTimeout(pollAgents, AGENTS_POLL_MS);
}

/** Logs when listing sessions starts or stops failing, not on every poll. */
function logAgentsFailure(failure) {
	if (failure === loggedAgentsFailure) return;
	loggedAgentsFailure = failure;
	streamDeck.logger.info(failure ? `listing sessions failed: ${failure}` : "listing sessions ok");
}

/**
 * The Session Status action. Claude Code's list of live sessions and the
 * transcripts' context feed one SessionBoard; each key draws its slot (ADR 0006).
 */
class SessionStatusAction extends StatKey {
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
		await loadSessionSettings();
		startAgentsPolling();
	}

	onWillDisappear(ev) {
		// A key that leaves the deck mid-hold may never get its key-up.
		this.#endHold(ev.action.id);
		super.onWillDisappear(ev);
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopAgentsPollingIfHidden, 0);
	}

	/** Each held key's long press, by action ID: `{ hold, slot, undoing, ticker, acted }`. */
	#holds = new Map();

	/** A held key shows its countdown; otherwise its slot. */
	image(action) {
		const held = this.#holds.get(action.id);
		const remaining = held?.hold.remaining(Date.now()) ?? null;
		// A quick tap shouldn't flash a countdown, so it shows only once the hold is clearly on.
		if (held && remaining !== null && HOLD_MS - remaining >= COUNTDOWN_AFTER_MS) {
			return sessionHoldFace(held.slot, remaining, { undoing: held.undoing });
		}
		return super.image(action);
	}

	/**
	 * A press starts a long press: on a session, it hides that session (the
	 * one in the slot now, even if it moves); on an empty slot, it brings back
	 * the most recently hidden one. Letting go sooner is a short press.
	 */
	onKeyDown(ev) {
		const slot = slotOf(ev.payload.settings);
		this.#endHold(ev.action.id);
		const sessionId = sessions.slots.find((v) => v.slot === slot)?.sessionId ?? null;
		const undoing = sessionId === null;
		const hold = new KeyHold({
			isValid: (target) => target === RESTORE || sessions.slots.some((v) => v.sessionId === target),
			act: (target) => (target === RESTORE ? board.restore() : board.hide(target)),
		});
		// An empty key with nothing to bring back has no long press, only the usual press.
		hold.press(undoing ? (board.canRestore() ? RESTORE : null) : sessionId, Date.now());
		const holding = hold.remaining(Date.now()) !== null;
		this.#holds.set(ev.action.id, { hold, slot, undoing, ticker: holding ? setInterval(() => this.#tick(ev.action), HOLD_TICK_MS) : null });
	}

	/** A short press marks a Done or Needs you session in that slot as seen, then refreshes. */
	async onKeyUp(ev) {
		const held = this.#holds.get(ev.action.id);
		this.#endHold(ev.action.id);
		// Once the long press has acted, letting go does nothing more. Anything
		// else, including a press on an empty key with nothing hidden, is a short press.
		if (held?.acted) return;
		board.acknowledge(slotOf(ev.payload.settings));
		await drawSessions();
		// The usual press: refresh every key and show a check.
		await super.onKeyDown(ev);
	}

	/** Moves a long press on: redraws its countdown, or, once it acts, the board. */
	async #tick(action) {
		const held = this.#holds.get(action.id);
		if (!held) return;
		const outcome = held.hold.tick(Date.now());
		if (!outcome) {
			await action.setImage(this.image(action)).catch(() => {});
			return;
		}
		clearInterval(held.ticker);
		held.acted = true;
		await drawSessions();
		await (outcome === "done" ? action.showOk() : action.showAlert()).catch(() => {});
	}

	#endHold(actionId) {
		const held = this.#holds.get(actionId);
		if (held) clearInterval(held.ticker);
		this.#holds.delete(actionId);
	}
}

const board = new SessionBoard();
/** The long press target on an empty slot: bring back the most recently hidden session. */
const RESTORE = Symbol("restore");
const MINUTE_MS = 60_000;
/** How far into a hold a Session Status key starts showing its countdown. */
const COUNTDOWN_AFTER_MS = 200;

/**
 * Hide idle sessions, the one setting every Session Status key shares
 * (Stream Deck global settings): minutes a Done session may wait before it
 * gives up its slot, or none to keep it.
 */
function applySessionSettings(globals) {
	const minutes = Number(globals?.hideIdleAfter);
	board.setIdleLimit(minutes > 0 ? minutes * MINUTE_MS : null);
}
let sessionSettingsLoaded = false;

/** Reads the shared setting once, when the first Session Status key appears. */
async function loadSessionSettings() {
	if (sessionSettingsLoaded) return;
	try {
		applySessionSettings(await streamDeck.settings.getGlobalSettings());
		sessionSettingsLoaded = true;
	} catch (err) {
		streamDeck.logger.warn(`reading global settings failed: ${err?.message ?? err}`);
	}
}
// A Session Status settings page changed it.
streamDeck.settings.onDidReceiveGlobalSettings((ev) => applySessionSettings(ev.settings));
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
			attentionAction.draw().catch(() => {});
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
		{ blink: blinkOn, titleSize: settings.titleSize, titleLines: settings.titleLines },
	);
});

/** Takes a fresh snapshot, redraws the Session Status keys and flashes the slots that need it. */
async function drawSessions() {
	try {
		sessions = board.snapshot(Date.now());
		updateBlinking();
		contextKey.takeSlots(sessions.slots);
		const { alerts } = sessions;
		await Promise.all([
			sessionAction.draw(),
			// A slot can change hands between refreshes, so the keys following one redraw with the board.
			contextAction.draw((settings) => followedSlot(settings) !== null),
			drawAttention(),
			alerts.length > 0 && sessionAction.alert((settings) => alerts.includes(slotOf(settings))),
		]);
	} catch (err) {
		streamDeck.logger.error(`session draw failed: ${err?.stack ?? err}`);
	}
}

/** The held permission prompts: those the hook has sent and the deck hasn't answered (ADR 0007). */
const heldPrompts = new ApprovalQueue({ onChange: () => drawApprovals() });
const listener = new ApprovalListener({ queue: heldPrompts });
const hookSettings = new HookSettings();
/** How the listener's last start went: `{ listening, failure }`. */
let listenerState = { listening: false, failure: null };
/** Whether the hook was installed when last checked. */
let hookInstalled = false;
/** Starts and stops run one after another, so a quick hide and show can't race. */
let listenerTurn = Promise.resolve();

/** Runs `step` after every earlier listener start or stop has finished. */
function onListenerTurn(step) {
	listenerTurn = listenerTurn.then(step).catch((err) => streamDeck.logger.error(`approval listener: ${err?.stack ?? err}`));
	return listenerTurn;
}

/** The oldest held permission prompt: the one the Pending key shows, and Approve and Deny answer. */
const pendingPrompt = () => heldPrompts.held()[0] ?? null;

/** Whether any Pending, Approve or Deny key is on the deck right now. */
const approvalKeysVisible = () => approvalActions.some((a) => a.visible);

/** Starts the listener and reading the live sessions, then redraws the approval keys. */
async function startApprovals() {
	startAgentsPolling();
	await onListenerTurn(async () => {
		const was = listenerState.failure;
		listenerState = await listener.start();
		if (listenerState.failure !== was) {
			streamDeck.logger.info(
				listenerState.failure ? `approval listener failed: ${listenerState.failure}` : `approval listener on port ${APPROVAL_PORT}`,
			);
		}
	});
	await refreshApprovalStatus();
}

/** Stops listening once no approval key is on the deck, so the hook's requests fail and the app's prompt carries on alone. */
function stopApprovalsIfHidden() {
	stopAgentsPollingIfHidden();
	if (approvalKeysVisible()) return;
	onListenerTurn(async () => {
		if (approvalKeysVisible()) return;
		await listener.stop();
		listenerState = { listening: false, failure: null };
	});
}

/** When the hook was last read, so a hook removed by hand shows within a refresh. */
let hookCheckedAt = 0;

/** Reads whether the hook is installed, then redraws the approval keys and an open Approve settings page. */
async function refreshApprovalStatus(error = null) {
	const hook = await hookSettings.status();
	hookInstalled = hook.installed;
	hookCheckedAt = Date.now();
	await Promise.all([drawApprovals(), sendApprovalStatus(error ?? hook.error)]);
}

/** The hook's status as the Approve key and its settings page show it. */
const approvalStatus = () => ({ installed: hookInstalled, listening: listenerState.listening, portFailure: listenerState.failure });

/**
 * The ID of the prompt the Pending key last drew, which an Approve hold aims
 * at, so a press can't lock onto a prompt you haven't seen yet. Null when it
 * drew nothing.
 */
let shownPendingId = null;

/** Redraws the Pending, Approve and Deny keys. */
async function drawApprovals() {
	shownPendingId = pendingPrompt()?.id ?? null;
	try {
		await Promise.all(approvalActions.map((a) => a.draw()));
	} catch (err) {
		streamDeck.logger.error(`approval draw failed: ${err?.stack ?? err}`);
	}
}

/**
 * One of the keys that answer held permission prompts. While any is visible,
 * the plugin listens for the PermissionRequest hook and reads the live
 * sessions (ADR 0007). `face()` draws its keys.
 */
class ApprovalKey extends SingletonAction {
	/** `face()` draws this action's keys; ApproveAction draws its own instead. */
	constructor(manifestId, face) {
		super();
		this.manifestId = manifestId;
		if (face) this.face = face;
	}

	get visible() {
		return [...this.actions].length > 0;
	}

	async draw() {
		const image = this.face();
		for (const action of this.actions) if (action.isKey()) await action.setImage(image);
	}

	async onWillAppear() {
		await startApprovals();
	}

	onWillDisappear() {
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopApprovalsIfHidden, 0);
	}
}

/**
 * The Pending key: pressing it refreshes, like any stat key. Each key draws
 * with its own Title settings.
 */
class PendingAction extends ApprovalKey {
	/** Each visible key's settings, by action ID. */
	#settings = new Map();

	async draw() {
		for (const action of this.actions) {
			if (action.isKey()) await action.setImage(this.face(this.#settings.get(action.id) ?? {}));
		}
	}

	async onWillAppear(ev) {
		this.#settings.set(ev.action.id, ev.payload.settings ?? {});
		await super.onWillAppear(ev);
	}

	/** Title settings changed in the Property Inspector: redraw now, not at the next prompt. */
	async onDidReceiveSettings(ev) {
		this.#settings.set(ev.action.id, ev.payload.settings ?? {});
		await this.draw();
	}

	onWillDisappear(ev) {
		this.#settings.delete(ev.action.id);
		super.onWillDisappear(ev);
	}

	async onKeyDown() {
		await Promise.all([refresh(), refreshApprovalStatus()]);
	}
}

/** The Deny key: a tap denies the pending permission prompt, and Claude carries on. */
class DenyAction extends ApprovalKey {
	async onKeyDown(ev) {
		const pending = pendingPrompt();
		if (pending && heldPrompts.deny(pending.id)) {
			streamDeck.logger.info(`denied ${pending.tool} from the deck`);
			await ev.action.showOk();
		}
	}
}

/** How often a held Approve or Session Status key redraws its countdown. */
const HOLD_TICK_MS = 100;

/**
 * The Approve key. Holding it for a second approves the prompt the Pending
 * key showed when the hold began. Its Property Inspector installs and removes
 * the hook.
 */
class ApproveAction extends ApprovalKey {
	#hold = new KeyHold({
		isValid: (id) => heldPrompts.held().some((p) => p.id === id),
		act: (id) => {
			const tool = heldPrompts.held().find((p) => p.id === id)?.tool;
			const done = heldPrompts.allow(id);
			if (done) streamDeck.logger.info(`approved ${tool} from the deck`);
			return done;
		},
	});
	#ticker = null;

	/** The face, counting down while the key is held. */
	face() {
		return approveFace({ pending: pendingPrompt(), status: approvalStatus(), remaining: this.#hold.remaining(Date.now()) });
	}

	onKeyDown() {
		this.#hold.press(shownPendingId, Date.now());
		clearInterval(this.#ticker);
		this.#ticker = setInterval(() => this.#tick(), HOLD_TICK_MS);
		return this.draw();
	}

	onKeyUp() {
		this.#hold.release();
		this.#stopTicking();
		return this.draw();
	}

	async #tick() {
		const outcome = this.#hold.tick(Date.now());
		if (this.#hold.remaining(Date.now()) === null) this.#stopTicking();
		await this.draw().catch(() => {});
		// A check for an approval, a warning for a hold whose prompt went away.
		if (outcome) for (const action of this.actions) if (action.isKey()) await (outcome === "done" ? action.showOk() : action.showAlert());
	}

	/** A key that leaves the deck mid-hold may never get its key-up, so the hold ends here. */
	onWillDisappear(ev) {
		this.#hold.release();
		this.#stopTicking();
		super.onWillDisappear(ev);
	}

	#stopTicking() {
		clearInterval(this.#ticker);
		this.#ticker = null;
	}

	onPropertyInspectorDidAppear() {
		return refreshApprovalStatus();
	}

	/** The Property Inspector's Install and Remove buttons. */
	async onSendToPlugin(ev) {
		const command = ev.payload?.command;
		if (command !== "install" && command !== "remove") return;
		let error = null;
		try {
			await (command === "install" ? hookSettings.install() : hookSettings.remove());
			streamDeck.logger.info(`approval hook: ${command} done`);
		} catch (err) {
			error = err?.message ?? String(err);
			streamDeck.logger.warn(`approval hook: ${command} failed: ${error}`);
		}
		await refreshApprovalStatus(error);
	}
}

/**
 * Tells an open Approve settings page whether the hook is installed, whether
 * the port could be bound, and why the last Install or Remove failed, if it did.
 */
async function sendApprovalStatus(error = null) {
	if (streamDeck.ui.action?.manifestId !== approveAction.manifestId) return;
	await streamDeck.ui.sendToPropertyInspector({ ...approvalStatus(), error, port: APPROVAL_PORT });
}

const pendingAction = new PendingAction("com.jamiebono.claude-deck.pending", (settings) => pendingFace(heldPrompts.held(), sessions.slots, settings));
const approveAction = new ApproveAction("com.jamiebono.claude-deck.approve");
const denyAction = new DenyAction("com.jamiebono.claude-deck.deny", () => denyFace({ pending: pendingPrompt() }));
const approvalActions = [pendingAction, approveAction, denyAction];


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
		await Promise.all([healthAction.draw(), alert && healthAction.alert(), drawAttention()]);
	} catch (err) {
		streamDeck.logger.error(`status page read failed: ${err?.stack ?? err}`);
	}
}

/**
 * The Session Context action. A key whose Follow setting names a Session
 * Status slot needs the live sessions, so it reads them like a Session Status key.
 */
class ContextAction extends StatKey {
	/** Whether any Session Context key on the deck follows a slot. */
	get followsSlot() {
		return this.allSettings.some((s) => followedSlot(s) !== null);
	}

	async onWillAppear(ev) {
		await super.onWillAppear(ev);
		await this.#watchSlots();
	}

	/** The Follow setting may have just changed to a slot, or away from one. */
	async onDidReceiveSettings(ev) {
		await super.onDidReceiveSettings(ev);
		await this.#watchSlots();
	}

	onWillDisappear(ev) {
		super.onWillDisappear(ev);
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopAgentsPollingIfHidden, 0);
	}

	/** Starts reading the live sessions while some key follows a slot; stops when nothing needs them. */
	async #watchSlots() {
		if (!this.followsSlot) return stopAgentsPollingIfHidden();
		// Hide idle sessions decides which session holds a slot, so it applies here too.
		await loadSessionSettings();
		startAgentsPolling();
	}
}

const contextKey = new ContextKey();
const contextAction = new ContextAction("com.jamiebono.claude-deck.context", (_, settings) => contextKey.face(settings));
/**
 * The Attention action (#41): the one thing that most needs you, from every
 * source at once, so while one is on the deck every read runs.
 */
class AttentionAction extends StatKey {
	/** The IDs of the Attention keys on the deck right now. */
	#shown = new Set();

	/**
	 * The first key to come into view starts the key afresh, so what changed
	 * while none was on the deck doesn't alert, and asks for fresh figures,
	 * as the first Usage Left and Service Health keys do.
	 */
	async onWillAppear(ev) {
		const first = this.#shown.size === 0;
		this.#shown.add(ev.action.id);
		if (first) attentionKey = new AttentionKey();
		await super.onWillAppear(ev);
		await loadSessionSettings();
		startAgentsPolling();
		// Draw from what's known now rather than wait for the next read.
		await drawAttention();
		await Promise.all([readUsage({ forced: first }), readHealth({ forced: first })]);
	}

	onWillDisappear(ev) {
		this.#shown.delete(ev.action.id);
		super.onWillDisappear(ev);
		// The disappearing action is still counted here, so check on the next tick.
		setTimeout(stopAgentsPollingIfHidden, 0);
	}

	/**
	 * A press marks what the key shows as seen and moves to the next thing. A
	 * session that needs you is marked seen on the board, as a press on its
	 * Session Status key would. With nothing to see, it refreshes like any key.
	 */
	async onKeyDown(ev) {
		const pressed = attentionKey.press(Date.now());
		if (!pressed) return super.onKeyDown(ev);
		if (pressed.acknowledge !== null) board.acknowledge(pressed.acknowledge);
		// drawSessions takes a fresh snapshot, which redraws this key too.
		await drawSessions();
		await ev.action.showOk();
	}
}

/** Replaced when the first Attention key comes into view; see AttentionAction. */
let attentionKey = new AttentionKey();
const attentionAction = new AttentionAction("com.jamiebono.claude-deck.attention", (_, settings) =>
	attentionKey.face({ ...settings, blink: blinkOn }, Date.now()),
);

/** Gives the Attention key the latest of every source, redraws it, and flashes it when something new tops it. */
async function drawAttention() {
	if (!attentionAction.visible) return;
	const { alert } = attentionKey.update(
		{ slots: sessions.slots, usage: usageReader.latest, health: { reading: healthReader.latest, failed: healthReader.failure !== null } },
		Date.now(),
	);
	await Promise.all([attentionAction.draw(), alert && attentionAction.alert()]);
}

/**
 * The Ask Matt key (ADR 0012). A tap types the /ask-matt skill and stops, as
 * the profile's Text keys do; holding it for HOLD_MS types "what next?" after
 * it and presses Enter. It types into whichever window has focus.
 */
class AskMattAction extends SingletonAction {
	/** A hold always has something to act on, so it only counts the time. */
	#hold = new KeyHold({ isValid: () => true, act: () => true });
	#ticker = null;
	/** The key being held, which shows the check or warning. */
	#pressed = null;

	constructor(manifestId) {
		super();
		this.manifestId = manifestId;
	}

	/** The face, counting down once a hold is clearly on, so a tap doesn't flash a countdown. */
	face() {
		const remaining = this.#hold.remaining(Date.now());
		return askMattFace({ remaining: remaining !== null && HOLD_MS - remaining >= COUNTDOWN_AFTER_MS ? remaining : null });
	}

	async draw() {
		const image = this.face();
		for (const action of this.actions) if (action.isKey()) await action.setImage(image);
	}

	onWillAppear(ev) {
		if (ev.action.isKey()) return ev.action.setImage(this.face());
	}

	onKeyDown(ev) {
		this.#pressed = ev.action;
		this.#hold.press(WHAT_NEXT, Date.now());
		clearInterval(this.#ticker);
		this.#ticker = setInterval(() => this.#tick(), HOLD_TICK_MS);
	}

	/** Letting go before the hold is done is a tap. After a long press, letting go does nothing more. */
	async onKeyUp(ev) {
		const tap = this.#hold.release();
		this.#stopTicking();
		await this.draw();
		if (tap) await this.#type(tapTyping, ev.action, { confirm: false });
	}

	async #tick() {
		const outcome = this.#hold.tick(Date.now());
		if (outcome) this.#stopTicking();
		await this.draw().catch(() => {});
		if (outcome === "done") await this.#type(holdTyping, this.#pressed, { confirm: true });
	}

	/** Types `typing`; a long press shows a check when it's typed, and either shows a warning when it can't be. */
	async #type({ text, enter }, action, { confirm }) {
		try {
			await typeText(text, { enter });
			if (confirm) await action?.showOk();
		} catch (err) {
			streamDeck.logger.warn(`typing for Ask Matt failed: ${err?.message ?? err}`);
			await action?.showAlert().catch(() => {});
		}
	}

	/** A key that leaves the deck mid-hold may never get its key-up, so the hold ends here. */
	onWillDisappear() {
		this.#hold.release();
		this.#stopTicking();
	}

	#stopTicking() {
		clearInterval(this.#ticker);
		this.#ticker = null;
	}
}

const askMattAction = new AskMattAction("com.jamiebono.claude-deck.ask-matt");

const keys = [
	new StatKey("com.jamiebono.claude-deck.today", renderToday),
	contextAction,
	new StatKey("com.jamiebono.claude-deck.window", renderWindow),
	usageAction,
	sessionAction,
	healthAction,
	attentionAction,
];

async function refresh() {
	if (busy) return;
	busy = true;
	try {
		// Not awaited: starting Claude Code takes seconds, and the other keys shouldn't wait for it.
		if (usageAction.visible || attentionAction.visible) readUsage();
		if (healthAction.visible || attentionAction.visible) readHealth();
		latest = await reader.read();
		// Each key showing a session that just left the smart zone flashes.
		const { alerts: crossedSessions } = contextKey.update(latest);
		board.observe(latest.sessions);
		// Alert alongside the draws so a failed draw can't swallow the one-off alert.
		await Promise.all([
			// Keys following a slot draw in drawSessions, once the slots are fresh too.
			// Session Status and Attention draw in drawSessions, with the fresh slots.
			...keys.filter((k) => k !== sessionAction && k !== attentionAction).map((k) => (k === contextAction ? k.draw((settings) => followedSlot(settings) === null) : k.draw())),
			drawSessions(),
			crossedSessions.length > 0 && contextAction.alert((settings) => crossedSessions.includes(contextKey.shownSession(settings))),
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
for (const a of approvalActions) streamDeck.actions.registerAction(a);
streamDeck.actions.registerAction(askMattAction);
streamDeck.connect();
