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
	/**
	 * Live sessions by session ID, oldest first. A session with `slot: null`
	 * is waiting for one, unless it's a hidden session (GLOSSARY.md): off the
	 * deck, by a long press or the Hide idle sessions setting, until its
	 * status changes or it's brought back.
	 */
	#sessions = new Map();
	#slotCount;
	/** How long a Done session may wait before it gives up its slot, in ms; null for never. */
	#idleLimit = null;
	/** Counts hidings, so undo brings back the most recently hidden session first. */
	#hidings = 0;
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
				s.broughtBack = false;
				// A hidden session that does something comes back, like a new one.
				if (s.hidden) {
					s.hidden = false;
					s.slot = this.#freeSlot();
				}
				if (ALERTING.has(status)) this.#alerting.add(s.sessionId);
			}
			// The list names the session with its session title; a /rename shows at the next read.
			s.listTitle = a.title ?? "";
			// The kind can change while the session stays Needs you: that only
			// redraws the key, it isn't a new status.
			s.need = s.status === "needs-you" ? (NEED_OF[a.waitingFor] ?? null) : null;
		}
		if (this.#idleLimit === null) return;
		for (const s of [...this.#sessions.values()]) {
			if (s.status === "done" && !s.hidden && !s.broughtBack && now - s.since > this.#idleLimit) this.#hide(s);
		}
	}

	/**
	 * Sets how long a Done session may wait before it gives up its slot, in
	 * ms, or null to keep it however long it waits. Applies from the next track().
	 */
	setIdleLimit(ms) {
		this.#idleLimit = ms;
	}

	/** Hides a session at once: its key was long-pressed. False when there's no such session on the deck. */
	hide(sessionId) {
		const s = this.#sessions.get(sessionId);
		if (!s || s.hidden) return false;
		this.#hide(s);
		return true;
	}

	/** Whether undo has a hidden session to bring back. */
	canRestore() {
		return [...this.#sessions.values()].some((s) => s.hidden);
	}

	/**
	 * Undo: brings back the most recently hidden session that is still live,
	 * into the lowest free slot. The idle limit leaves it be until its status
	 * next changes. False when nothing is hidden.
	 */
	restore() {
		const latest = [...this.#sessions.values()].filter((s) => s.hidden).sort((a, b) => b.hiddenAt - a.hiddenAt)[0];
		if (!latest) return false;
		latest.hidden = false;
		latest.broughtBack = true;
		latest.slot = this.#freeSlot();
		return true;
	}

	/**
	 * Takes per-session transcript context and session titles:
	 * `[{ sessionId, title, context }]`. It only fills in live sessions;
	 * transcripts never make a session live. Their title stands in only while
	 * the list of live sessions gives none; a session keeps its last one.
	 */
	observe(sessions) {
		for (const o of sessions) {
			const s = this.#sessions.get(o.sessionId);
			if (!s) continue;
			s.context = o.context;
			if (o.title) s.transcriptTitle = o.title;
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
			.map(({ slot, sessionId, project, listTitle, transcriptTitle, status, need, since, seen, context }) => ({
				slot,
				sessionId,
				project,
				title: listTitle || transcriptTitle,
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
		const s = {
			sessionId: id,
			project,
			listTitle: "",
			transcriptTitle: "",
			status,
			need: null,
			since: now,
			seen: false,
			context: null,
			slot: this.#freeSlot(),
			hidden: false,
			hiddenAt: 0,
			broughtBack: false,
		};
		this.#sessions.set(id, s);
		return s;
	}

	/** The session leaves its slot, and the oldest waiting session takes it. */
	#end(id) {
		const s = this.#sessions.get(id);
		if (!s) return;
		this.#sessions.delete(id);
		this.#alerting.delete(id);
		this.#free(s.slot);
	}

	/** Takes a session off the deck, freeing its slot, until its status changes or it's brought back. */
	#hide(s) {
		const slot = s.slot;
		s.slot = null;
		s.hidden = true;
		s.hiddenAt = ++this.#hidings;
		this.#alerting.delete(s.sessionId);
		this.#free(slot);
	}

	/** A slot came free: the oldest session waiting for one (not a hidden one) takes it. */
	#free(slot) {
		if (slot === null) return;
		const waiting = [...this.#sessions.values()].find((w) => w.slot === null && !w.hidden);
		if (waiting) waiting.slot = slot;
	}

	/** The lowest slot no live session holds, or null when all are taken. */
	#freeSlot() {
		const taken = new Set([...this.#sessions.values()].map((s) => s.slot));
		for (let slot = 1; slot <= this.#slotCount; slot++) if (!taken.has(slot)) return slot;
		return null;
	}
}
