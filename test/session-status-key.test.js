import { test } from "node:test";
import assert from "node:assert/strict";
import { sessionHoldFace, sessionStatusFace } from "../src/session-status-key.js";
import { read } from "./read-face.js";

const now = new Date(2026, 11, 14, 9, 0, 0).getTime();
const MINUTE = 60_000;
const BLUE = "#539BF5";
const GREEN = "#57AB5A";
const AMBER = "#E3B341";
const RED = "#E5534B";
const DIM = "#9B9893";

/** One slot as SessionBoard's snapshot gives it. */
function slot(overrides = {}) {
	return {
		slot: 1,
		sessionId: "s1",
		project: "claude-deck",
		status: "working",
		since: now - 4 * MINUTE,
		seen: false,
		context: { used: 47_000, model: "claude-opus-5-5" },
		...overrides,
	};
}

test("an empty slot says so", () => {
	const face = read(sessionStatusFace(undefined, 3, now));
	assert.equal(face.title, "SLOT 3");
	assert.equal(face.headline, "—");
	assert.equal(face.detail, "no session");
});

test("the headline names the session status in its color, under the project", () => {
	const at = (status) => read(sessionStatusFace(slot({ status }), 1, now));
	assert.equal(at("working").title, "claude-deck");
	assert.deepEqual([at("working").headline, at("working").headlineColor], ["working", BLUE]);
	assert.deepEqual([at("needs-you").headline, at("needs-you").headlineColor], ["needs you", RED]);
	assert.deepEqual([at("done").headline, at("done").headlineColor], ["done", GREEN]);
});

test("a seen done session is dimmed", () => {
	assert.equal(read(sessionStatusFace(slot({ status: "done", seen: true }), 1, now)).headlineColor, DIM);
});

test("the bar follows the session's smart zone", () => {
	assert.equal(read(sessionStatusFace(slot(), 1, now)).barColor, GREEN);
	assert.equal(read(sessionStatusFace(slot({ context: { used: 130_000, model: "m" } }), 1, now)).barColor, AMBER);
	assert.equal(read(sessionStatusFace(slot({ context: { used: 160_000, model: "m" } }), 1, now)).barColor, RED);
});

test("the detail line shows context used, then how long it has waited on you", () => {
	assert.equal(read(sessionStatusFace(slot(), 1, now)).detail, "47k");
	assert.equal(read(sessionStatusFace(slot({ status: "done" }), 1, now)).detail, "47k · 4m");
	assert.equal(read(sessionStatusFace(slot({ status: "done", context: null }), 1, now)).detail, "4m");
});

const BG = "#1F1E1D";

test("needs you blinks: the lit frame is solid red with white text, the other is the normal face", () => {
	const lit = read(sessionStatusFace(slot({ status: "needs-you" }), 1, now, { blink: true }));
	assert.equal(lit.background, RED);
	assert.equal(lit.headline, "needs you");
	assert.equal(lit.headlineColor, "#FFFFFF");
	const unlit = read(sessionStatusFace(slot({ status: "needs-you" }), 1, now, { blink: false }));
	assert.equal(unlit.background, BG);
	assert.equal(unlit.headlineColor, RED);
});

test("once pressed, needs you stops blinking but stays red; other statuses never blink", () => {
	const pressed = read(sessionStatusFace(slot({ status: "needs-you", seen: true }), 1, now, { blink: true }));
	assert.equal(pressed.background, BG);
	assert.equal(pressed.headlineColor, RED);
	assert.equal(read(sessionStatusFace(slot({ status: "done" }), 1, now, { blink: true })).background, BG);
});

test("needs you names its kind: approve? for a permission prompt, question for a question", () => {
	const at = (need) => read(sessionStatusFace(slot({ status: "needs-you", need }), 1, now));
	assert.deepEqual([at("permission-prompt").headline, at("permission-prompt").headlineColor], ["approve?", RED]);
	assert.deepEqual([at("question").headline, at("question").headlineColor], ["question", RED]);
	assert.equal(at(null).headline, "needs you", "no known kind keeps the plain headline");
});

test("the kind blinks like needs you", () => {
	const lit = read(sessionStatusFace(slot({ status: "needs-you", need: "question" }), 1, now, { blink: true }));
	assert.equal(lit.background, RED);
	assert.equal(lit.headline, "question");
});

test("a held key counts down to hiding its session, or on an empty slot to bringing one back", () => {
	const hiding = read(sessionHoldFace(3, 650, { undoing: false }));
	assert.deepEqual([hiding.title, hiding.headline, hiding.detail], ["SLOT 3", "0.7", "hold to hide"]);
	const undo = read(sessionHoldFace(5, 200, { undoing: true }));
	assert.deepEqual([undo.headline, undo.detail], ["0.2", "hold to undo"]);
});

test("a session with a title shows it in place of the project, on up to two lines", () => {
	const face = read(sessionStatusFace(slot({ title: "Approvals from the deck keys" }), 1, now));
	assert.deepEqual(face.labelLines, ["Approvals from", "the deck keys"]);
	assert.equal(face.labelSize, 14);
	assert.equal(face.headline, "working");
});

test("Title size and Title lines shape the title, as on Session Context", () => {
	const face = read(sessionStatusFace(slot({ title: "Approvals from the deck keys" }), 1, now, { titleSize: "large", titleLines: "1" }));
	assert.equal(face.labelSize, 16);
	assert.equal(face.labelLines.length, 1);
	assert.ok(face.labelLines[0].endsWith("…"), face.labelLines[0]);
});

test("a session without a title still shows its project", () => {
	assert.equal(read(sessionStatusFace(slot({ title: "" }), 1, now)).title, "claude-deck");
});

test("the lit Needs you frame draws the title in white too", () => {
	const face = read(sessionStatusFace(slot({ title: "Fix it", status: "needs-you" }), 1, now, { blink: true }));
	assert.equal(face.background, RED);
	assert.deepEqual(face.labelLines, ["Fix it"]);
});
