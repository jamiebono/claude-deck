import { test } from "node:test";
import assert from "node:assert/strict";
import { ApprovalQueue } from "../src/approval-queue.js";

const t0 = new Date(2026, 11, 18, 9, 0, 0).getTime();
const SECOND = 1000;

/** A PermissionRequest hook's body, as Claude Code posts it. */
function prompt(session, tool = "Bash", toolInput = { command: "npm test" }) {
	return { session_id: session, hook_event_name: "PermissionRequest", tool_name: tool, tool_input: toolInput, cwd: "C:\\work" };
}

/** A queue that is listening, and a way to see what each request was answered with. */
function setup() {
	const queue = new ApprovalQueue();
	queue.open();
	const replies = new Map();
	const receive = (body, at = t0) => {
		const key = Symbol();
		replies.set(key, []);
		const id = queue.receive(body, (reply) => replies.get(key).push(reply), at);
		return { id, replies: replies.get(key) };
	};
	return { queue, receive };
}

const ALLOW = { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } };
const DENY = {
	hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "deny", message: "Denied from Stream Deck" } },
};

/** One interactive session as parseAgents gives it. */
const agent = (session, status = "waiting", waitingFor = "permission prompt") => ({
	sessionId: session,
	cwd: "C:\\work",
	startedAt: t0,
	status,
	title: "",
	waitingFor: status === "waiting" ? waitingFor : null,
});

test("held permission prompts come out oldest first, with session, tool, preview and arrival time", () => {
	const { queue, receive } = setup();
	receive(prompt("b", "Edit", { file_path: "C:\\work\\src\\a.js", old_string: "x" }), t0 + SECOND);
	receive(prompt("a", "Bash", { command: "npm   test\n  --watch" }), t0);
	assert.deepEqual(
		queue.held().map(({ id, ...p }) => p),
		[
			{ sessionId: "a", tool: "Bash", preview: "npm test --watch", arrivedAt: t0, cwd: null, title: null },
			{ sessionId: "b", tool: "Edit", preview: "C:\\work\\src\\a.js", arrivedAt: t0 + SECOND, cwd: null, title: null },
		],
	);
});

test("questions pass straight through with no decision, so they stay in the app", () => {
	const { queue, receive } = setup();
	for (const tool of ["AskUserQuestion", "ExitPlanMode"]) {
		const r = receive(prompt("a", tool, { questions: [] }));
		assert.equal(r.id, null);
		assert.deepEqual(r.replies, [{}]);
	}
	assert.deepEqual(queue.held(), []);
});

test("while the queue isn't open (no Approve key visible), every request passes straight through", () => {
	const { queue, receive } = setup();
	queue.close();
	const r = receive(prompt("a"));
	assert.deepEqual(r.replies, [{}]);
	assert.deepEqual(queue.held(), []);
});

test("allow and deny answer the hook once, with the deck's decision, and release the prompt", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	const b = receive(prompt("b"));
	assert.equal(queue.allow(a.id), true);
	assert.equal(queue.deny(b.id), true);
	assert.deepEqual(a.replies, [ALLOW]);
	assert.deepEqual(b.replies, [DENY]);
	assert.deepEqual(queue.held(), []);
	assert.equal(queue.allow(a.id), false, "a prompt that's gone can't be answered again");
	assert.deepEqual(a.replies, [ALLOW]);
});

test("closing the queue drops every held prompt with no decision", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	queue.close();
	assert.deepEqual(a.replies, [{}]);
	assert.deepEqual(queue.held(), []);
});

test("drop: once its session stops waiting on a permission prompt (answered in the app)", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	queue.track([agent("a")], t0 + SECOND);
	assert.equal(queue.held().length, 1, "still waiting: held");
	queue.track([agent("a", "busy")], t0 + 2 * SECOND);
	assert.deepEqual(a.replies, [{}]);
	assert.deepEqual(queue.held(), []);
});

test("drop: a session waiting on a question instead isn't waiting on the permission prompt", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	queue.track([agent("a")], t0 + SECOND);
	queue.track([agent("a", "waiting", "input needed")], t0 + 2 * SECOND);
	assert.deepEqual(a.replies, [{}]);
});

test("a list read just after the prompt arrived may not show it yet: the prompt is held until it settles", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	queue.track([agent("a", "busy")], t0 + SECOND);
	queue.track([], t0 + SECOND);
	assert.equal(queue.held().length, 1);
	queue.track([agent("a", "idle")], t0 + 10 * SECOND);
	assert.deepEqual(a.replies, [{}], "never seen waiting, and long past settling: answered in the app");
});

test("drop: when its session leaves the list", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	const b = receive(prompt("b"));
	queue.track([agent("a"), agent("b")], t0 + SECOND);
	queue.track([agent("b")], t0 + 2 * SECOND);
	assert.deepEqual(a.replies, [{}]);
	assert.deepEqual(b.replies, []);
	assert.deepEqual(queue.held().map((p) => p.sessionId), ["b"]);
});

test("drop: when the request closes, so the prompt leaves the queue", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	assert.equal(queue.drop(a.id), true);
	assert.deepEqual(queue.held(), []);
});

test("drop: after 590 seconds, just inside the hook's 600-second timeout", () => {
	const { queue, receive } = setup();
	const a = receive(prompt("a"));
	const b = receive(prompt("b"), t0 + 10 * SECOND);
	queue.expire(t0 + 589 * SECOND);
	assert.equal(queue.held().length, 2);
	queue.expire(t0 + 590 * SECOND);
	assert.deepEqual(a.replies, [{}]);
	assert.deepEqual(b.replies, []);
});

test("the queue says when it changes, so keys can redraw at once", () => {
	let changes = 0;
	const queue = new ApprovalQueue({ onChange: () => changes++ });
	queue.open();
	const id = queue.receive(prompt("a"), () => {}, t0);
	assert.equal(changes, 1);
	queue.receive(prompt("a", "AskUserQuestion"), () => {}, t0);
	assert.equal(changes, 1, "a question never enters the queue");
	queue.track([agent("a")], t0 + SECOND);
	assert.equal(changes, 1, "nothing dropped");
	queue.allow(id);
	assert.equal(changes, 2);
});

test("once the list shows a held prompt's session, the prompt carries its folder and title, joined on session ID", () => {
	const { queue, receive } = setup();
	receive(prompt("a"));
	assert.equal(queue.held()[0].cwd, null, "not in a list yet");
	queue.track([{ ...agent("a"), cwd: "C:\\work\\claude-deck", title: "Approvals" }], t0 + SECOND);
	const [p] = queue.held();
	assert.equal(p.cwd, "C:\\work\\claude-deck");
	assert.equal(p.title, "Approvals");
});
