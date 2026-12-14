// The Session Status keys' model: which live sessions hold which slots, and
// each one's session status. Pure: hook events and transcript activity go in,
// a snapshot comes out (ADR 0005, docs/design/session-status.md).

/** Session Status keys can be set to slots 1 to 8. */
export const MAX_SLOTS = 8;

/** A live session with no hook event and no transcript write for this long has ended without saying so. */
export const LIVE_MS = 12 * 60 * 60 * 1000;
/** Without hooks, a session whose transcript was written this recently counts as Working. */
export const WORKING_MS = 30 * 1000;

/** The session status each hook event moves a session to; events not listed leave it alone. */
const STATUS_AFTER = {
	UserPromptSubmit: "working",
	PreToolUse: "working",
	PostToolUse: "working",
	PostToolUseFailure: "working",
	SubagentStart: "working",
	PermissionDenied: "working",
	ElicitationResult: "working",
	PermissionRequest: "needs-you",
	Elicitation: "needs-you",
	Stop: "done",
	StopFailure: "done",
	Interrupt: "done",
};

/** Notifications that mean the session is blocked on you; the rest (idle_prompt and so on) change nothing. */
const NEEDS_YOU_NOTIFICATIONS = new Set(["permission_prompt", "elicitation_dialog", "agent_needs_input"]);

function statusAfter(event) {
	if (event.hook_event_name === "Notification") {
		return NEEDS_YOU_NOTIFICATIONS.has(event.notification_type) ? "needs-you" : null;
	}
	return STATUS_AFTER[event.hook_event_name] ?? null;
}

/** The session statuses that flash the key when a session moves to them. */
const ALERTING = new Set(["needs-you", "done"]);

/** The last folder in a path, for either slash. */
const folderName = (path) => path.split(/[\\/]/).filter(Boolean).pop() ?? "";

export class SessionBoard {
	/** Live sessions by session ID, oldest first. A session with `slot: null` is waiting for one. */
	#sessions = new Map();
	#slotCount;
	/** Session IDs that moved to an alerting status since the last snapshot. */
	#alerting = new Set();
	/** Sessions that sent SessionEnd. Their transcripts don't bring them back; a hook event (a resume) does. */
	#ended = new Set();

	constructor({ slotCount = MAX_SLOTS } = {}) {
		this.#slotCount = slotCount;
	}

	/** Records one hook event Claude Code posted. */
	record(event, now) {
		const id = event.session_id;
		if (!id) return;
		if (event.hook_event_name === "SessionEnd") {
			this.#end(id);
			this.#ended.add(id);
			return;
		}
		this.#ended.delete(id);
		const s = this.#sessions.get(id) ?? this.#add(id, folderName(event.cwd ?? ""), "working", now);
		s.fromHooks = true;
		s.lastActivity = Math.max(s.lastActivity, now);
		if (event.hook_event_name === "SubagentStart") s.agents++;
		if (event.hook_event_name === "SubagentStop") s.agents = Math.max(0, s.agents - 1);
		const next = statusAfter(event);
		// A subagent can outlive its session's turn; only a block on you should wake a Done session.
		const fromSubagent = Boolean(event.agent_id);
		if (fromSubagent && s.status === "done" && next !== "needs-you") return;
		if (next && next !== s.status) {
			s.status = next;
			s.since = now;
			s.seen = false;
			if (ALERTING.has(next)) this.#alerting.add(id);
		}
	}

	/**
	 * Records per-session transcript activity: `[{ sessionId, project, startedAt,
	 * lastWriteAt, context }]`. It gives every session its project and context,
	 * and gives a session no hook has reported on a status guessed from how
	 * recently its transcript was written. A guess never alerts.
	 */
	observe(sessions, now) {
		for (const o of [...sessions].sort((a, b) => a.startedAt - b.startedAt)) {
			if (now - o.lastWriteAt >= LIVE_MS || this.#ended.has(o.sessionId)) continue;
			const guess = now - o.lastWriteAt < WORKING_MS ? "working" : "done";
			const s = this.#sessions.get(o.sessionId) ?? this.#add(o.sessionId, o.project, guess, o.lastWriteAt);
			if (o.project) s.project = o.project;
			s.context = o.context;
			s.lastActivity = Math.max(s.lastActivity, o.lastWriteAt);
			if (!s.fromHooks && s.status !== guess) {
				s.status = guess;
				s.since = now;
				s.seen = false;
			}
		}
	}

	/** A new live session, in the lowest free slot or waiting for one. */
	#add(id, project, status, now) {
		const s = {
			sessionId: id,
			project,
			status,
			since: now,
			seen: false,
			agents: 0,
			context: null,
			slot: this.#freeSlot(),
			lastActivity: now,
			fromHooks: false,
		};
		this.#sessions.set(id, s);
		return s;
	}

	/** The key for `slot` was pressed: a Done session there counts as seen. */
	acknowledge(slot) {
		for (const s of this.#sessions.values()) if (s.slot === slot && s.status === "done") s.seen = true;
	}

	/** The session leaves its slot, and the oldest waiting session takes it. */
	#end(id) {
		const s = this.#sessions.get(id);
		if (!s) return;
		this.#sessions.delete(id);
		this.#alerting.delete(id);
		if (s.slot === null) return;
		const waiting = [...this.#sessions.values()].find((w) => w.slot === null);
		if (waiting) waiting.slot = s.slot;
	}

	/** The lowest slot no live session holds, or null when all are taken. */
	#freeSlot() {
		const taken = new Set([...this.#sessions.values()].map((s) => s.slot));
		for (let slot = 1; slot <= this.#slotCount; slot++) if (!taken.has(slot)) return slot;
		return null;
	}

	/**
	 * The live sessions that hold a slot, as the keys draw them, and the slots
	 * to flash: those whose session moved to Needs you or Done since the last
	 * snapshot. Taking a snapshot clears the alerts.
	 */
	snapshot(now) {
		for (const s of [...this.#sessions.values()]) if (now - s.lastActivity >= LIVE_MS) this.#end(s.sessionId);
		const slots = [...this.#sessions.values()]
			.filter((s) => s.slot !== null)
			.map(({ slot, sessionId, project, status, since, seen, agents, context }) => ({
				slot,
				sessionId,
				project,
				status,
				since,
				seen,
				agents,
				context,
			}));
		const alerts = slots.filter((s) => this.#alerting.has(s.sessionId)).map((s) => s.slot);
		this.#alerting.clear();
		return { slots, alerts };
	}
}
