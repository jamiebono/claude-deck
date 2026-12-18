// The Session Status keys' model: which live sessions hold which slots, and
// each one's session status. Pure: Claude Code's list of live sessions and
// transcript context go in, a snapshot comes out (ADR 0006,
// docs/design/session-status.md).

/** Session Status keys can be set to slots 1 to 15, a full page of a standard deck. */
export const MAX_SLOTS = 15;

/** The session status for each `status` that `claude agents --json` reports. */
const STATUS_OF = {
	busy: "working",
	waiting: "needs-you",
	idle: "done",
};

/**
 * The kind of Needs you for each `waitingFor` that `claude agents --json`
 * reports: a permission prompt or a question (GLOSSARY.md). Any other value
 * names no kind, so an undocumented new one can't break the key.
 */
const NEED_OF = {
	"permission prompt": "permission-prompt",
	"sandbox request": "permission-prompt",
	"worker request": "permission-prompt",
	"input needed": "question",
	"dialog open": "question",
};

/** Whether a session in `claude agents --json` is waiting on a permission prompt right now. */
export const waitsOnPermissionPrompt = (agent) =>
	STATUS_OF[agent?.status] === "needs-you" && NEED_OF[agent?.waitingFor] === "permission-prompt";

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

	constructor({ slotCount = MAX_SLOTS } = {}) {
		this.#slotCount = slotCount;
	}

	/**
	 * Takes Claude Code's list of live interactive sessions:
	 * `[{ sessionId, cwd, startedAt, status, waitingFor }]`. A session in the list is live
	 * and has its status; one missing from it has ended. Pass only a list that
	 * was read in full: a failed read is not an empty list.
	 */
	track(agents, now) {
		const listed = new Set(agents.map((a) => a.sessionId));
		for (const id of [...this.#sessions.keys()]) if (!listed.has(id)) this.#end(id);
		for (const a of [...agents].sort((x, y) => x.startedAt - y.startedAt)) {
			const status = STATUS_OF[a.status];
			let s = this.#sessions.get(a.sessionId);
			if (!s) {
				s = this.#add(a.sessionId, folderName(a.cwd ?? ""), status ?? "working", now);
			} else if (status && status !== s.status) {
				s.status = status;
				s.since = now;
				s.seen = false;
				if (ALERTING.has(status)) this.#alerting.add(s.sessionId);
			}
			// The kind can change while the session stays Needs you: that only
			// redraws the key, it isn't a new status.
			s.need = s.status === "needs-you" ? (NEED_OF[a.waitingFor] ?? null) : null;
		}
	}

	/**
	 * Takes per-session transcript context: `[{ sessionId, context }]`. It only
	 * fills in live sessions; transcripts never make a session live.
	 */
	observe(sessions) {
		for (const o of sessions) {
			const s = this.#sessions.get(o.sessionId);
			if (s) s.context = o.context;
		}
	}

	/**
	 * The key for `slot` was pressed: a Done or Needs you session there counts
	 * as seen (dimmed, or no longer blinking) until its status next changes.
	 */
	acknowledge(slot) {
		for (const s of this.#sessions.values()) if (s.slot === slot && ALERTING.has(s.status)) s.seen = true;
	}

	/**
	 * The live sessions that hold a slot, as the keys draw them, and the slots
	 * to flash: those whose session moved to Needs you or Done since the last
	 * snapshot. Taking a snapshot clears the alerts.
	 */
	snapshot(now) {
		const slots = [...this.#sessions.values()]
			.filter((s) => s.slot !== null)
			.map(({ slot, sessionId, project, status, need, since, seen, context }) => ({
				slot,
				sessionId,
				project,
				status,
				need,
				since,
				seen,
				context,
			}));
		const alerts = slots.filter((s) => this.#alerting.has(s.sessionId)).map((s) => s.slot);
		this.#alerting.clear();
		return { slots, alerts };
	}

	/** A new live session, in the lowest free slot or waiting for one. */
	#add(id, project, status, now) {
		const s = { sessionId: id, project, status, need: null, since: now, seen: false, context: null, slot: this.#freeSlot() };
		this.#sessions.set(id, s);
		return s;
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
}
