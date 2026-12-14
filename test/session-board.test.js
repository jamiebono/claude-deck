import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionBoard } from "../src/session-board.js";

const t0 = new Date(2026, 11, 14, 9, 0, 0).getTime();
const SECOND = 1000;

/** A hook event as Claude Code POSTs it. */
function hook(name, session, extra = {}) {
	return {
		hook_event_name: name,
		session_id: session,
		cwd: `C:\\work\\${session}-project`,
		transcript_path: `C:\\Users\\me\\.claude\\projects\\x\\${session}.jsonl`,
		...extra,
	};
}

/** The slot views in a snapshot, keyed by slot number. */
function slots(board, now) {
	return Object.fromEntries(board.snapshot(now).slots.map((s) => [s.slot, s]));
}

test("a prompt makes a session live in slot 1, working, named after its folder", () => {
	const board = new SessionBoard();
	board.record(hook("UserPromptSubmit", "a"), t0);
	const s = slots(board, t0)[1];
	assert.equal(s.sessionId, "a");
	assert.equal(s.status, "working");
	assert.equal(s.project, "a-project");
});

test("hook events move the session status: needs you, back to working, done", () => {
	const board = new SessionBoard();
	const status = () => slots(board, t0)[1].status;
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(hook("PermissionRequest", "a", { tool_name: "Bash" }), t0 + SECOND);
	assert.equal(status(), "needs-you");
	board.record(hook("PostToolUse", "a", { tool_name: "Bash" }), t0 + 2 * SECOND);
	assert.equal(status(), "working");
	board.record(hook("Stop", "a"), t0 + 3 * SECOND);
	assert.equal(status(), "done");
});

test("sessions keep their slot; an ended session's slot goes to the next new session", () => {
	const board = new SessionBoard();
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(hook("UserPromptSubmit", "b"), t0 + SECOND);
	board.record(hook("UserPromptSubmit", "c"), t0 + 2 * SECOND);
	board.record(hook("SessionEnd", "a", { reason: "prompt_input_exit" }), t0 + 3 * SECOND);
	let s = slots(board, t0 + 3 * SECOND);
	assert.equal(s[1], undefined);
	assert.equal(s[2].sessionId, "b");
	assert.equal(s[3].sessionId, "c");
	board.record(hook("UserPromptSubmit", "d"), t0 + 4 * SECOND);
	s = slots(board, t0 + 4 * SECOND);
	assert.equal(s[1].sessionId, "d");
	assert.equal(s[2].sessionId, "b");
});

test("with every slot full, a new session waits, and the oldest waiting one takes the next free slot", () => {
	const board = new SessionBoard({ slotCount: 2 });
	for (const [i, id] of ["a", "b", "c", "d"].entries()) board.record(hook("UserPromptSubmit", id), t0 + i * SECOND);
	let s = slots(board, t0 + 4 * SECOND);
	assert.deepEqual(Object.keys(s), ["1", "2"]);
	board.record(hook("SessionEnd", "a"), t0 + 5 * SECOND);
	board.record(hook("UserPromptSubmit", "e"), t0 + 6 * SECOND);
	s = slots(board, t0 + 6 * SECOND);
	assert.equal(s[1].sessionId, "c");
	assert.equal(s[2].sessionId, "b");
});

test("a slot alerts once when its session moves to needs you or done", () => {
	const board = new SessionBoard();
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(hook("UserPromptSubmit", "b"), t0);
	assert.deepEqual(board.snapshot(t0).alerts, []);
	board.record(hook("PermissionRequest", "b"), t0 + SECOND);
	assert.deepEqual(board.snapshot(t0 + SECOND).alerts, [2]);
	assert.deepEqual(board.snapshot(t0 + SECOND).alerts, []);
	board.record(hook("Stop", "a"), t0 + 2 * SECOND);
	board.record(hook("Stop", "a"), t0 + 3 * SECOND);
	assert.deepEqual(board.snapshot(t0 + 3 * SECOND).alerts, [1]);
});

test("pressing marks a done session as seen until its next turn; needs you can't be seen", () => {
	const board = new SessionBoard();
	const seen = () => slots(board, t0)[1].seen;
	board.record(hook("PermissionRequest", "a"), t0);
	board.acknowledge(1);
	assert.equal(seen(), false);
	board.record(hook("Stop", "a"), t0);
	assert.equal(seen(), false);
	board.acknowledge(1);
	assert.equal(seen(), true);
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(hook("Stop", "a"), t0);
	assert.equal(seen(), false);
});

test("subagents count toward their session and never take a slot", () => {
	const board = new SessionBoard();
	const sub = (name, agent) => hook(name, "a", { agent_id: agent, agent_type: "general-purpose" });
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(sub("SubagentStart", "x"), t0);
	board.record(sub("SubagentStart", "y"), t0);
	let s = slots(board, t0);
	assert.deepEqual(Object.keys(s), ["1"]);
	assert.equal(s[1].agents, 2);
	board.record(sub("SubagentStop", "x"), t0);
	assert.equal(slots(board, t0)[1].agents, 1);
});

test("a background subagent's tool calls don't wake a done session, but its permission prompt does", () => {
	const board = new SessionBoard();
	const sub = (name) => hook(name, "a", { agent_id: "x", agent_type: "general-purpose" });
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(sub("SubagentStart"), t0);
	board.record(hook("Stop", "a"), t0);
	board.record(sub("PreToolUse"), t0 + SECOND);
	assert.equal(slots(board, t0)[1].status, "done");
	board.record(sub("PermissionRequest"), t0 + 2 * SECOND);
	assert.equal(slots(board, t0)[1].status, "needs-you");
});

const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

/** Transcript activity for one session, as summarize reports it. */
function seen(session, { startedAt, lastWriteAt, used = 50_000 }) {
	return { sessionId: session, project: `${session}-project`, startedAt, lastWriteAt, context: { used } };
}

test("without hooks, sessions come from transcripts: working if just written, else done, slotted by start time", () => {
	const board = new SessionBoard();
	board.observe(
		[
			seen("late", { startedAt: t0 - HOUR, lastWriteAt: t0 - 10 * SECOND }),
			seen("early", { startedAt: t0 - 3 * HOUR, lastWriteAt: t0 - 5 * MINUTE }),
			seen("stale", { startedAt: t0 - 20 * HOUR, lastWriteAt: t0 - 13 * HOUR }),
		],
		t0,
	);
	const s = slots(board, t0);
	assert.deepEqual(Object.keys(s), ["1", "2"]);
	assert.equal(s[1].sessionId, "early");
	assert.equal(s[1].status, "done");
	assert.equal(s[2].sessionId, "late");
	assert.equal(s[2].status, "working");
	assert.deepEqual(s[2].context, { used: 50_000 });
	assert.deepEqual(board.snapshot(t0).alerts, []);
});

test("hook events beat transcript guesses for the same session", () => {
	const board = new SessionBoard();
	board.record(hook("PermissionRequest", "a"), t0);
	board.observe([seen("a", { startedAt: t0 - HOUR, lastWriteAt: t0 })], t0 + 5 * MINUTE);
	const s = slots(board, t0 + 5 * MINUTE)[1];
	assert.equal(s.status, "needs-you");
	assert.equal(s.project, "a-project");
	assert.deepEqual(s.context, { used: 50_000 });
});

test("a session with no hook event or transcript write for 12 hours stops being live", () => {
	const board = new SessionBoard();
	board.record(hook("Stop", "a"), t0);
	assert.equal(slots(board, t0 + 11 * HOUR)[1].sessionId, "a");
	assert.deepEqual(slots(board, t0 + 12 * HOUR), {});
});

test("an ended session stays ended despite its recent transcript, until it is resumed", () => {
	const board = new SessionBoard();
	board.record(hook("UserPromptSubmit", "a"), t0);
	board.record(hook("SessionEnd", "a", { reason: "prompt_input_exit" }), t0 + SECOND);
	board.observe([seen("a", { startedAt: t0, lastWriteAt: t0 })], t0 + 2 * SECOND);
	assert.deepEqual(slots(board, t0 + 2 * SECOND), {});
	board.record(hook("UserPromptSubmit", "a"), t0 + HOUR);
	assert.equal(slots(board, t0 + HOUR)[1].sessionId, "a");
});
