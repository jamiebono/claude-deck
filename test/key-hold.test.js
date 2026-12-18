import { test } from "node:test";
import assert from "node:assert/strict";
import { ApprovalQueue } from "../src/approval-queue.js";
import { KeyHold, formatCountdown } from "../src/key-hold.js";

const T0 = 1_000_000;

/** A queue holding one Bash prompt, and the replies its hook got. */
function setup() {
	const queue = new ApprovalQueue();
	queue.open();
	const replies = [];
	const id = queue.receive({ session_id: "s1", tool_name: "Bash", tool_input: { command: "mkdir x" } }, (r) => replies.push(r), T0);
	const isHeld = (target) => queue.held().some((p) => p.id === target);
	const hold = new KeyHold({ act: (target) => queue.allow(target), isValid: isHeld });
	return { queue, replies, id, hold };
}

const allowed = (replies) => replies.some((r) => r.hookSpecificOutput?.decision?.behavior === "allow");

test("letting go before one second sends nothing", () => {
	const { replies, id, hold, queue } = setup();
	hold.press(id, T0);
	hold.tick(T0 + 500);
	hold.release(T0 + 900);
	hold.tick(T0 + 2_000);
	assert.equal(replies.length, 0);
	assert.equal(queue.held().length, 1);
});

test("a full hold approves the prompt it was pressed on, once, and no other", () => {
	const { queue, replies, id, hold } = setup();
	const later = [];
	queue.receive({ session_id: "s2", tool_name: "Write", tool_input: { file_path: "a.txt" } }, (r) => later.push(r), T0 + 100);
	hold.press(id, T0 + 200);
	hold.tick(T0 + 1_199);
	assert.equal(replies.length, 0);
	hold.tick(T0 + 1_200);
	hold.tick(T0 + 2_500);
	hold.release(T0 + 2_600);
	assert.equal(replies.length, 1);
	assert.ok(allowed(replies));
	assert.equal(later.length, 0);
	assert.deepEqual(
		queue.held().map((p) => p.tool),
		["Write"],
	);
});

test("a prompt answered elsewhere during the hold sends nothing, not even to the next prompt", () => {
	const { queue, replies, id, hold } = setup();
	const later = [];
	queue.receive({ session_id: "s2", tool_name: "Write", tool_input: { file_path: "a.txt" } }, (r) => later.push(r), T0 + 100);
	hold.press(id, T0 + 200);
	queue.drop(id); // answered in the app
	hold.tick(T0 + 1_500);
	assert.equal(allowed(replies), false);
	assert.equal(later.length, 0);
	assert.equal(queue.held().length, 1);
});

test("while held, the key knows how much of the hold is left; otherwise it isn't counting", () => {
	const { id, hold } = setup();
	assert.equal(hold.remaining(T0), null);
	hold.press(id, T0);
	assert.equal(hold.remaining(T0 + 300), 700);
	hold.release(T0 + 400);
	assert.equal(hold.remaining(T0 + 500), null);
});

test("a press with nothing pending starts no hold", () => {
	const { replies, hold } = setup();
	hold.press(null, T0);
	assert.equal(hold.remaining(T0 + 100), null);
	hold.tick(T0 + 2_000);
	assert.equal(replies.length, 0);
});

test("a hold whose prompt goes away stops counting at once, and says it missed", () => {
	const { queue, id, hold } = setup();
	hold.press(id, T0);
	queue.drop(id);
	assert.equal(hold.tick(T0 + 200), "missed");
	assert.equal(hold.remaining(T0 + 200), null);
});

test("a completed hold says it's done", () => {
	const { id, hold } = setup();
	hold.press(id, T0);
	assert.equal(hold.tick(T0 + 500), null);
	assert.equal(hold.tick(T0 + 1_000), "done");
});

test("letting go before one second is a short press; letting go after the hold acted isn't", () => {
	const { id, hold } = setup();
	hold.press(id, T0);
	assert.equal(hold.release(), true);
	hold.press(id, T0 + 2_000);
	hold.tick(T0 + 3_000);
	assert.equal(hold.release(), false);
	assert.equal(hold.release(), false);
});

test("a countdown reads in tenths of a second, rounded up", () => {
	assert.equal(formatCountdown(1000), "1.0");
	assert.equal(formatCountdown(650), "0.7");
	assert.equal(formatCountdown(1), "0.1");
	assert.equal(formatCountdown(0), "0.0");
});
