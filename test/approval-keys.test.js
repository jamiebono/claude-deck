import { test } from "node:test";
import assert from "node:assert/strict";
import { approveFace, denyFace, pendingFace } from "../src/approval-keys.js";
import { read } from "./read-face.js";

const GREEN = "#57AB5A";
const AMBER = "#E3B341";
const RED = "#E5534B";
const DIM = "#9B9893";

/** One held permission prompt as ApprovalQueue.held() gives it. */
function prompt(overrides = {}) {
	return {
		id: 1,
		sessionId: "s2",
		tool: "Bash",
		preview: "mkdir build && npm run pack",
		arrivedAt: 0,
		cwd: "C:\\Users\\me\\_Projects\\claude-deck",
		title: "Approvals",
		...overrides,
	};
}

/** The Session Status board's slots, by the same session IDs. */
const slots = [
	{ slot: 1, sessionId: "s1", project: "other" },
	{ slot: 2, sessionId: "s2", project: "claude-deck" },
];

const installed = { installed: true, portFailure: null };

test("Pending with nothing waiting shows a dimmed dash", () => {
	const face = read(pendingFace([], slots));
	assert.equal(face.headline, "—");
	assert.equal(face.headlineColor, DIM);
	assert.equal(face.badge, null);
});

test("Pending shows the oldest prompt: slot and folder, tool, and a preview", () => {
	const face = read(pendingFace([prompt({ title: null })], slots));
	assert.equal(face.title, "2 · claude-deck");
	assert.equal(face.headline, "Bash");
	assert.match(face.detail, /^mkdir build/);
	assert.ok(face.detail.length <= 16, face.detail);
	assert.equal(face.badge, null);
});

test("Pending counts the other waiting prompts in a +N badge", () => {
	const face = read(pendingFace([prompt(), prompt({ id: 2, tool: "Write" }), prompt({ id: 3, tool: "Edit" })], slots));
	assert.equal(face.headline, "Bash");
	assert.equal(face.badge, "+2");
});

test("Pending names the folder from the prompt when its session has no slot yet", () => {
	const face = read(pendingFace([prompt({ sessionId: "s9", title: null })], slots));
	assert.equal(face.title, "claude-deck");
	const unknown = read(pendingFace([prompt({ sessionId: "s9", cwd: null, title: null })], slots));
	assert.equal(unknown.title, "PENDING");
});

test("Approve and Deny are lit only while a prompt is pending", () => {
	const approve = read(approveFace({ pending: prompt(), status: installed, remaining: null }));
	const deny = read(denyFace({ pending: prompt(), status: installed }));
	assert.equal(approve.headlineColor, GREEN);
	assert.equal(deny.headlineColor, RED);
	const idleApprove = read(approveFace({ pending: null, status: installed, remaining: null }));
	const idleDeny = read(denyFace({ pending: null, status: installed }));
	assert.equal(idleApprove.headlineColor, DIM);
	assert.equal(idleDeny.headlineColor, DIM);
});

test("Approve counts down while it's held", () => {
	const face = read(approveFace({ pending: prompt(), status: installed, remaining: 650 }));
	assert.equal(face.headline, "0.7");
	assert.equal(face.headlineColor, GREEN);
});

test("Approve warns when the hook isn't installed", () => {
	const face = read(approveFace({ pending: null, status: { installed: false, portFailure: null }, remaining: null }));
	assert.equal(face.headline, "no hook");
	assert.equal(face.headlineColor, AMBER);
});

test("Approve warns when the port is taken", () => {
	const face = read(approveFace({ pending: null, status: { installed: true, portFailure: "EADDRINUSE" }, remaining: null }));
	assert.equal(face.headline, "port?");
	assert.equal(face.headlineColor, AMBER);
	assert.match(face.detail, /47619/);
});

test("Pending names the session by its title after its slot, on up to two lines", () => {
	const face = read(pendingFace([prompt({ title: "Approvals from the deck keys" })], slots));
	assert.equal(face.labelLines.length, 2);
	assert.equal(face.labelLines[0], "2 · Approvals");
	assert.ok(face.labelLines[1].startsWith("from the deck") && face.labelLines[1].endsWith("…"), face.labelLines[1]);
	assert.equal(face.labelSize, 14);
	assert.equal(face.headline, "Bash");
	assert.match(face.detail, /^mkdir build/);
});

test("Pending's Title size and Title lines shape the title, as on Session Context", () => {
	const face = read(pendingFace([prompt({ title: "Approvals from the deck keys" })], slots, { titleSize: "small", titleLines: "1" }));
	assert.equal(face.labelSize, 12);
	assert.deepEqual(face.labelLines, ["2 · Approvals fr…"]);
});

test("Pending shows the title alone when its session has no slot yet", () => {
	assert.deepEqual(read(pendingFace([prompt({ sessionId: "s9" })], slots)).labelLines, ["Approvals"]);
});

test("Pending falls back to the title its Session Status slot knows", () => {
	const titled = [{ slot: 2, sessionId: "s2", project: "claude-deck", title: "From the transcript" }];
	assert.deepEqual(read(pendingFace([prompt({ title: null })], titled)).labelLines, ["2 · From the", "transcript"]);
});
