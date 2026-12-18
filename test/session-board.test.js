import { test } from "node:test";
import assert from "node:assert/strict";
import { SessionBoard } from "../src/session-board.js";

const t0 = new Date(2026, 11, 14, 9, 0, 0).getTime();
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** One interactive session as `claude agents --json` lists it. */
function agent(session, status = "busy", { startedAt = t0, waitingFor, title } = {}) {
	return { sessionId: session, cwd: `C:\\work\\${session}-project`, startedAt, status, ...(waitingFor && { waitingFor }), ...(title && { title }) };
}

/** The slot views in a snapshot, keyed by slot number. */
function slots(board, now = t0) {
	return Object.fromEntries(board.snapshot(now).slots.map((s) => [s.slot, s]));
}

const ids = (board, now) => Object.fromEntries(Object.entries(slots(board, now)).map(([slot, s]) => [slot, s.sessionId]));

test("a listed session takes slot 1, named after its folder, with its status", () => {
	const board = new SessionBoard();
	board.track([agent("a", "busy")], t0);
	const s = slots(board)[1];
	assert.equal(s.sessionId, "a");
	assert.equal(s.project, "a-project");
	assert.equal(s.status, "working");
});

test("busy is working, waiting is needs you, idle is done", () => {
	const board = new SessionBoard();
	const at = (status) => {
		board.track([agent("a", status, { waitingFor: status === "waiting" ? "permission prompt" : undefined })], t0);
		return slots(board)[1].status;
	};
	assert.equal(at("busy"), "working");
	assert.equal(at("waiting"), "needs-you");
	assert.equal(at("idle"), "done");
});

test("new sessions take the lowest free slot in start order, and keep it", () => {
	const board = new SessionBoard();
	board.track([agent("b", "busy", { startedAt: t0 + SECOND }), agent("a", "busy", { startedAt: t0 })], t0);
	assert.deepEqual(ids(board), { 1: "a", 2: "b" });
	board.track([agent("b"), agent("a"), agent("c", "busy", { startedAt: t0 + 2 * SECOND })], t0 + MINUTE);
	assert.deepEqual(ids(board), { 1: "a", 2: "b", 3: "c" });
});

test("a session missing from the list has ended: its slot goes to the next new session", () => {
	const board = new SessionBoard();
	board.track([agent("a"), agent("b", "busy", { startedAt: t0 + 1 }), agent("c", "busy", { startedAt: t0 + 2 })], t0);
	board.track([agent("b"), agent("c")], t0 + SECOND);
	assert.deepEqual(ids(board), { 2: "b", 3: "c" });
	board.track([agent("b"), agent("c"), agent("d", "busy", { startedAt: t0 + SECOND })], t0 + 2 * SECOND);
	assert.deepEqual(ids(board), { 1: "d", 2: "b", 3: "c" });
});

test("with every slot full, a new session waits, and the oldest waiting one takes the next free slot", () => {
	const board = new SessionBoard({ slotCount: 2 });
	const list = (...names) => names.map((n) => agent(n, "busy", { startedAt: t0 + "abcde".indexOf(n) }));
	board.track(list("a", "b", "c", "d"), t0);
	assert.deepEqual(ids(board), { 1: "a", 2: "b" });
	board.track(list("b", "c", "d", "e"), t0 + SECOND);
	assert.deepEqual(ids(board), { 1: "c", 2: "b" });
});

test("a slot alerts once when its session moves to needs you or done, never on first sight", () => {
	const board = new SessionBoard();
	board.track([agent("a", "idle"), agent("b", "busy", { startedAt: t0 + 1 })], t0);
	assert.deepEqual(board.snapshot(t0).alerts, []);
	board.track([agent("a", "idle"), agent("b", "waiting", { startedAt: t0 + 1 })], t0 + SECOND);
	assert.deepEqual(board.snapshot(t0 + SECOND).alerts, [2]);
	assert.deepEqual(board.snapshot(t0 + SECOND).alerts, []);
	board.track([agent("a", "idle"), agent("b", "idle", { startedAt: t0 + 1 })], t0 + 2 * SECOND);
	assert.deepEqual(board.snapshot(t0 + 2 * SECOND).alerts, [2]);
});

test("since is when the session entered its status", () => {
	const board = new SessionBoard();
	board.track([agent("a", "busy")], t0);
	board.track([agent("a", "idle")], t0 + MINUTE);
	board.track([agent("a", "idle")], t0 + 2 * MINUTE);
	assert.equal(slots(board, t0 + 2 * MINUTE)[1].since, t0 + MINUTE);
});

test("pressing marks a session as seen until its status next changes", () => {
	const board = new SessionBoard();
	const seen = () => slots(board)[1].seen;
	board.track([agent("a", "busy")], t0);
	board.acknowledge(1);
	assert.equal(seen(), false, "a working session has nothing to see");
	board.track([agent("a", "waiting")], t0);
	board.acknowledge(1);
	assert.equal(seen(), true, "a needs-you session stops blinking once pressed");
	board.track([agent("a", "idle")], t0);
	assert.equal(seen(), false);
	board.acknowledge(1);
	assert.equal(seen(), true);
	board.track([agent("a", "busy")], t0);
	board.track([agent("a", "idle")], t0);
	assert.equal(seen(), false);
});

test("transcripts give each live session its context, and never add a session", () => {
	const board = new SessionBoard();
	board.track([agent("a")], t0);
	board.observe([
		{ sessionId: "a", project: "alpha", context: { used: 50_000, model: "m" } },
		{ sessionId: "gone", project: "old", context: { used: 9_000, model: "m" } },
	]);
	assert.deepEqual(ids(board), { 1: "a" });
	assert.deepEqual(slots(board)[1].context, { used: 50_000, model: "m" });
});

test("the live session list names each session, and a /rename shows at the next read", () => {
	const board = new SessionBoard();
	board.track([agent("a", "busy", { title: "First name" })], t0);
	assert.equal(slots(board)[1].title, "First name");
	// The list's name wins over the transcripts'.
	board.observe([{ sessionId: "a", project: "alpha", title: "Older transcript title", context: null }]);
	assert.equal(slots(board)[1].title, "First name");
	board.track([agent("a", "busy", { title: "Renamed" })], t0);
	assert.equal(slots(board)[1].title, "Renamed");
});

test("transcripts give each live session its session title, which a refresh without one keeps", () => {
	const board = new SessionBoard();
	board.track([agent("a")], t0);
	assert.equal(slots(board)[1].title, "");
	board.observe([{ sessionId: "a", project: "alpha", title: "Fix the parser", context: { used: 1_000, model: "m" } }]);
	assert.equal(slots(board)[1].title, "Fix the parser");
	board.observe([{ sessionId: "a", project: "alpha", title: "", context: { used: 2_000, model: "m" } }]);
	assert.equal(slots(board)[1].title, "Fix the parser");
});

test("needs you says whether it is a permission prompt or a question, from waitingFor", () => {
	const board = new SessionBoard();
	const need = (waitingFor) => {
		board.track([agent("a", "waiting", { waitingFor })], t0);
		return slots(board)[1].need;
	};
	assert.equal(need("permission prompt"), "permission-prompt");
	assert.equal(need("sandbox request"), "permission-prompt");
	assert.equal(need("worker request"), "permission-prompt");
	assert.equal(need("input needed"), "question");
	assert.equal(need("dialog open"), "question");
	assert.equal(need("something new"), null, "an unknown value names no kind");
	assert.equal(need(undefined), null);
});

test("a session that isn't needs you has no kind, whatever waitingFor says", () => {
	const board = new SessionBoard();
	board.track([agent("a", "busy", { waitingFor: "permission prompt" })], t0);
	assert.equal(slots(board)[1].need, null);
});

test("a change of kind while still needs you neither alerts nor clears seen", () => {
	const board = new SessionBoard();
	board.track([agent("a", "busy")], t0);
	board.track([agent("a", "waiting", { waitingFor: "permission prompt" })], t0 + SECOND);
	assert.deepEqual(board.snapshot(t0 + SECOND).alerts, [1]);
	board.acknowledge(1);
	board.track([agent("a", "waiting", { waitingFor: "input needed" })], t0 + 2 * SECOND);
	const s = slots(board, t0 + 2 * SECOND)[1];
	assert.equal(s.need, "question");
	assert.equal(s.seen, true);
	assert.equal(s.since, t0 + SECOND);
	assert.deepEqual(board.snapshot(t0 + 2 * SECOND).alerts, []);
});

test("with an idle limit, a done session idle past it gives up its slot; working and needs-you never do", () => {
	const board = new SessionBoard();
	board.setIdleLimit(30 * MINUTE);
	const list = [agent("a", "idle"), agent("b", "busy", { startedAt: t0 + 1 }), agent("c", "waiting", { startedAt: t0 + 2, waitingFor: "permission prompt" })];
	board.track(list, t0);
	board.track(list, t0 + 30 * MINUTE);
	assert.deepEqual(ids(board), { 1: "a", 2: "b", 3: "c" });
	board.track(list, t0 + 31 * MINUTE);
	assert.deepEqual(ids(board), { 2: "b", 3: "c" });
});

test("with no idle limit (Never), a done session keeps its slot however long it waits", () => {
	const board = new SessionBoard();
	board.track([agent("a", "idle")], t0);
	board.track([agent("a", "idle")], t0 + 24 * 60 * MINUTE);
	assert.deepEqual(ids(board), { 1: "a" });
});

test("hiding a session frees its slot at once, for a session that was waiting for one", () => {
	const board = new SessionBoard({ slotCount: 2 });
	const list = [agent("a", "idle"), agent("b", "busy", { startedAt: t0 + 1 }), agent("c", "busy", { startedAt: t0 + 2 })];
	board.track(list, t0);
	board.hide("a");
	assert.deepEqual(ids(board), { 1: "c", 2: "b" });
	board.track(list, t0 + SECOND);
	assert.deepEqual(ids(board), { 1: "c", 2: "b" });
});

test("a hidden session comes back when its status changes, in the lowest free slot", () => {
	const board = new SessionBoard();
	board.track([agent("a", "idle"), agent("b", "busy", { startedAt: t0 + 1 })], t0);
	board.hide("a");
	board.track([agent("a", "busy"), agent("b", "busy", { startedAt: t0 + 1 })], t0 + MINUTE);
	assert.deepEqual(ids(board), { 1: "a", 2: "b" });
	assert.equal(slots(board)[1].status, "working");
});

test("undo brings back the most recently hidden live session, then the one before, skipping ended ones", () => {
	const board = new SessionBoard();
	const list = (...names) => names.map((n) => agent(n, "idle", { startedAt: t0 + "abc".indexOf(n) }));
	board.track(list("a", "b", "c"), t0);
	board.hide("a");
	board.hide("b");
	board.hide("c");
	board.track(list("a", "b"), t0 + SECOND); // c ended while hidden
	assert.equal(board.restore(), true);
	assert.deepEqual(ids(board), { 1: "b" });
	assert.equal(board.restore(), true);
	assert.deepEqual(ids(board), { 1: "b", 2: "a" });
	assert.equal(board.restore(), false);
});

test("a session brought back isn't hidden again by the idle limit until its status changes", () => {
	const board = new SessionBoard();
	board.setIdleLimit(30 * MINUTE);
	board.track([agent("a", "idle")], t0);
	board.track([agent("a", "idle")], t0 + 31 * MINUTE);
	assert.deepEqual(ids(board), {});
	board.restore();
	board.track([agent("a", "idle")], t0 + 90 * MINUTE);
	assert.deepEqual(ids(board), { 1: "a" });
	board.track([agent("a", "busy")], t0 + 91 * MINUTE);
	board.track([agent("a", "idle")], t0 + 92 * MINUTE);
	board.track([agent("a", "idle")], t0 + 123 * MINUTE);
	assert.deepEqual(ids(board), {});
});

test("the board says whether there's a hidden session to bring back", () => {
	const board = new SessionBoard();
	board.track([agent("a", "idle")], t0);
	assert.equal(board.canRestore(), false);
	board.hide("a");
	assert.equal(board.canRestore(), true);
	board.track([], t0 + SECOND); // it ended while hidden
	assert.equal(board.canRestore(), false);
});
