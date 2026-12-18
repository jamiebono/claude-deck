import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { ApprovalQueue } from "../src/approval-queue.js";
import { ApprovalListener } from "../src/approval-listener.js";

const body = (tool = "Bash") =>
	JSON.stringify({ session_id: "s1", hook_event_name: "PermissionRequest", tool_name: tool, tool_input: { command: "ls" } });

/** A listener on a free loopback port, with its queue. */
async function started() {
	const queue = new ApprovalQueue();
	const listener = new ApprovalListener({ queue, port: 0 });
	assert.deepEqual(await listener.start(), { listening: true, failure: null });
	return { queue, listener, url: `http://127.0.0.1:${listener.port}/permission` };
}

/** Resolves once the queue holds `n` permission prompts. */
async function held(queue, n = 1) {
	while (queue.pending().length < n) await new Promise((r) => setTimeout(r, 5));
	return queue.pending();
}

test("a posted permission prompt is held until the deck answers, and the answer is the hook's reply", async () => {
	const { queue, listener, url } = await started();
	const reply = fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: body() });
	const [p] = await held(queue);
	assert.equal(p.tool, "Bash");
	queue.allow(p.id);
	const res = await reply;
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), { hookSpecificOutput: { hookEventName: "PermissionRequest", decision: { behavior: "allow" } } });
	await listener.stop();
});

test("a question is answered at once with no decision", async () => {
	const { listener, url } = await started();
	const res = await fetch(url, { method: "POST", body: body("AskUserQuestion") });
	assert.deepEqual(await res.json(), {});
	await listener.stop();
});

test("a body that isn't JSON gets no decision rather than an error", async () => {
	const { queue, listener, url } = await started();
	const res = await fetch(url, { method: "POST", body: "not json" });
	assert.equal(res.status, 200);
	assert.deepEqual(await res.json(), {});
	assert.deepEqual(queue.pending(), []);
	await listener.stop();
});

test("anything but a POST to /permission is not found", async () => {
	const { listener, url } = await started();
	assert.equal((await fetch(url)).status, 404);
	assert.equal((await fetch(url.replace("/permission", "/other"), { method: "POST", body: body() })).status, 404);
	await listener.stop();
});

test("a request that closes before it's answered leaves the queue", async () => {
	const { queue, listener, url } = await started();
	const req = http.request(url, { method: "POST" });
	req.on("error", () => {});
	req.end(body());
	await held(queue);
	req.destroy();
	while (queue.pending().length > 0) await new Promise((r) => setTimeout(r, 5));
	await listener.stop();
});

test("stopping drops held prompts with no decision and stops listening", async () => {
	const { queue, listener, url } = await started();
	const reply = fetch(url, { method: "POST", body: body() });
	await held(queue);
	await listener.stop();
	assert.deepEqual(await (await reply).json(), {});
	await assert.rejects(fetch(url, { method: "POST", body: body() }));
});

test("a port another program holds is reported, not swapped for another", async () => {
	const { listener: first } = await started();
	const second = new ApprovalListener({ queue: new ApprovalQueue(), port: first.port });
	assert.deepEqual(await second.start(), { listening: false, failure: "EADDRINUSE" });
	assert.equal(second.port, first.port);
	await second.stop();
	await first.stop();
});

test("it binds to the loopback address only", async () => {
	const { listener } = await started();
	assert.equal(listener.address, "127.0.0.1");
	await listener.stop();
});
