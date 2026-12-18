// The permission prompts the PermissionRequest hook has sent and the deck
// hasn't answered yet (ADR 0007). Pure: hook requests, Claude Code's list of
// live sessions and the time go in; replies to the hook come out.
import { waitsOnPermissionPrompt } from "./session-board.js";

/** The most characters of a command or path a held permission prompt keeps for its preview. */
export const PREVIEW_CHARS = 80;

/**
 * How long a held permission prompt is kept: just inside the hook's
 * 600-second timeout, so the deck lets go before Claude Code gives up on it.
 */
export const HOLD_MS = 590 * 1000;

/**
 * How long after a permission prompt arrives Claude Code's list of live
 * sessions may still not show its session waiting on it. Until then, a list
 * that doesn't show it isn't taken to mean it was answered in the app.
 */
export const PROMPT_SETTLE_MS = 5 * 1000;

/**
 * Tools whose PermissionRequest is a question, not a permission prompt
 * (GLOSSARY.md). They pass straight through so the app answers them.
 */
const QUESTION_TOOLS = new Set(["AskUserQuestion", "ExitPlanMode"]);

/** No decision: the app's own prompt carries on as if the hook weren't there. */
export const NO_DECISION = Object.freeze({});

/** The hook's reply for each decision the deck can make. Deny doesn't interrupt Claude. */
const DECISION = {
	allow: { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } },
	deny: {
		hookSpecificOutput: {
			hookEventName: "PermissionRequest",
			decision: { behavior: "deny", message: "Denied from Stream Deck" },
		},
	},
};

/** The tool_input field each tool's preview comes from; other tools use their first text field. */
const PREVIEW_FIELD = ["command", "file_path", "notebook_path", "path", "url", "pattern", "query"];

/** A short one-line preview of what a tool call would do. */
function previewOf(toolInput) {
	if (typeof toolInput !== "object" || toolInput === null) return "";
	const field = PREVIEW_FIELD.find((f) => typeof toolInput[f] === "string");
	const text = field ? toolInput[field] : (Object.values(toolInput).find((v) => typeof v === "string") ?? "");
	const line = text.replace(/\s+/g, " ").trim();
	return line.length > PREVIEW_CHARS ? `${line.slice(0, PREVIEW_CHARS - 1)}…` : line;
}

export class ApprovalQueue {
	/** Held permission prompts by ID. */
	#held = new Map();
	#nextId = 1;
	#open = false;
	#onChange;

	constructor({ onChange = () => {} } = {}) {
		this.#onChange = onChange;
	}

	/** Starts holding permission prompts. */
	open() {
		this.#open = true;
	}

	/** Stops holding permission prompts, and drops every held one. */
	close() {
		this.#open = false;
		for (const id of [...this.#held.keys()]) this.drop(id);
	}

	/**
	 * Takes one hook request: its parsed body, a `reply(body)` that answers
	 * the hook, and when it arrived. Returns the held request's ID, or null
	 * when it was answered straight away with no decision: a question, or a
	 * queue that isn't open.
	 */
	receive(body, reply, now) {
		if (!this.#open || QUESTION_TOOLS.has(body?.tool_name)) {
			reply(NO_DECISION);
			return null;
		}
		const id = this.#nextId++;
		this.#held.set(id, {
			id,
			sessionId: String(body?.session_id ?? ""),
			tool: String(body?.tool_name ?? ""),
			preview: previewOf(body?.tool_input),
			arrivedAt: now,
			seenWaiting: false,
			cwd: null,
			title: null,
			reply,
		});
		this.#onChange();
		return id;
	}

	/** Approves a held permission prompt once. False when it's no longer held. */
	allow(id) {
		return this.#answer(id, DECISION.allow);
	}

	/** Denies a held permission prompt; Claude carries on. False when it's no longer held. */
	deny(id) {
		return this.#answer(id, DECISION.deny);
	}

	/** Lets go of a held permission prompt with no decision, so only the app answers it. */
	drop(id) {
		return this.#answer(id, NO_DECISION);
	}

	/**
	 * Takes Claude Code's list of live sessions, read at `readAt` (parseAgents'
	 * output; pass only a list read in full). Drops each held permission
	 * prompt whose session has left the list or is no longer waiting on a
	 * permission prompt: the user answered it in the app. A prompt that
	 * arrived within PROMPT_SETTLE_MS of the read is kept unless the list had
	 * already shown its session waiting. A held prompt whose session is listed
	 * takes its folder and title from the list: the hook's session_id is the
	 * list's sessionId.
	 */
	track(agents, readAt) {
		const listed = new Map(agents.map((a) => [a.sessionId, a]));
		for (const held of [...this.#held.values()]) {
			const session = listed.get(held.sessionId);
			if (session) {
				held.cwd = session.cwd;
				held.title = session.title;
			}
			if (waitsOnPermissionPrompt(session)) held.seenWaiting = true;
			else if (held.seenWaiting || held.arrivedAt <= readAt - PROMPT_SETTLE_MS) this.drop(held.id);
		}
	}

	/** Drops each permission prompt held for HOLD_MS or more by `now`. */
	expire(now) {
		for (const held of [...this.#held.values()]) if (now - held.arrivedAt >= HOLD_MS) this.drop(held.id);
	}

	/**
	 * The held permission prompts, oldest first:
	 * `[{ id, sessionId, tool, preview, arrivedAt, cwd, title }]`. `cwd` and
	 * `title` are null until the list of live sessions has shown the session;
	 * its slot is the Session Status board's, by the same session ID.
	 */
	held() {
		return [...this.#held.values()]
			.sort((a, b) => a.arrivedAt - b.arrivedAt || a.id - b.id)
			.map(({ id, sessionId, tool, preview, arrivedAt, cwd, title }) => ({ id, sessionId, tool, preview, arrivedAt, cwd, title }));
	}

	#answer(id, body) {
		const held = this.#held.get(id);
		if (!held) return false;
		this.#held.delete(id);
		held.reply(body);
		this.#onChange();
		return true;
	}
}
