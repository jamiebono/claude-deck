import { test } from "node:test";
import assert from "node:assert/strict";
import { parseAgents } from "../src/agents.js";

// Trimmed from real `claude agents --json` output (Claude Code 2.1.346).
const output = JSON.stringify([
	{ id: "03ba5126", cwd: "C:\\docs\\toolkit", kind: "background", startedAt: 1782929960987, sessionId: "03ba5126-d08d", name: "gap engine", state: "blocked" },
	{ pid: 30376, cwd: "C:\\work\\claude-deck", kind: "interactive", startedAt: 1797261374680, sessionId: "809055cd-4552", name: "Stream Deck agent tracking", status: "busy" },
	{ pid: 38156, cwd: "C:\\work\\claude-deck", kind: "interactive", startedAt: 1797263730603, sessionId: "6ca1e839-b97e", name: "Example.com page download", status: "waiting", waitingFor: "permission prompt" },
]);

test("only interactive sessions count, with what the board needs", () => {
	assert.deepEqual(parseAgents(output), [
		{ sessionId: "809055cd-4552", cwd: "C:\\work\\claude-deck", startedAt: 1797261374680, status: "busy", title: "Stream Deck agent tracking", waitingFor: null },
		{ sessionId: "6ca1e839-b97e", cwd: "C:\\work\\claude-deck", startedAt: 1797263730603, status: "waiting", title: "Example.com page download", waitingFor: "permission prompt" },
	]);
});

test("no sessions is an empty list", () => {
	assert.deepEqual(parseAgents("[]\n"), []);
});

test("output that isn't a list is a failed read, not an empty one", () => {
	assert.throws(() => parseAgents("Error: something went wrong"));
	assert.throws(() => parseAgents('{"error":"nope"}'));
});
