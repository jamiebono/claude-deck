import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { HealthReader } from "../src/health-reader.js";

const recorded = readFileSync(new URL("./fixtures/service-status.json", import.meta.url), "utf8");
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * A reader with a clock the test moves and a stand-in for the status page.
 * `reads` counts the fetches; each resolves with `answer`, or rejects if
 * `answer` is an Error.
 */
function setup(answer = recorded) {
	const t = { now: new Date(2026, 11, 18, 10, 0, 0).getTime(), reads: 0, answer };
	const fetchStatus = async () => {
		t.reads++;
		if (t.answer instanceof Error) throw t.answer;
		return t.answer;
	};
	t.reader = new HealthReader({ fetchStatus, now: () => t.now });
	return t;
}

test("the first poll reads, and the status carries the time it was read", async () => {
	const t = setup();
	assert.equal(t.reader.latest, null);
	await t.reader.poll();
	assert.equal(t.reads, 1);
	assert.deepEqual(t.reader.latest, { status: { indicator: "none", description: "All Systems Operational" }, readAt: t.now });
	assert.equal(t.reader.failure, null);
});

test("polling reads again only once 5 minutes have passed", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += 4 * MINUTE + 59 * SECOND;
	await t.reader.poll();
	assert.equal(t.reads, 1);
	t.now += SECOND;
	await t.reader.poll();
	assert.equal(t.reads, 2);
});

test("forcing reads straight away, but never within 30 seconds of the last read", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += 29 * SECOND;
	await t.reader.force();
	assert.equal(t.reads, 1);
	t.now += SECOND;
	await t.reader.force();
	assert.equal(t.reads, 2);
});

test("a failed read keeps the last status and says why", async () => {
	const t = setup();
	await t.reader.poll();
	const before = t.reader.latest;
	t.answer = new Error("getaddrinfo ENOTFOUND status.claude.com");
	t.now += 5 * MINUTE;
	await t.reader.poll();
	assert.equal(t.reader.latest, before);
	assert.equal(t.reader.failure, "unreachable");

	t.answer = "<html>maintenance</html>";
	t.now += 5 * MINUTE;
	await t.reader.poll();
	assert.equal(t.reader.latest, before);
	assert.equal(t.reader.failure, "unreadable");

	t.answer = recorded;
	t.now += 5 * MINUTE;
	await t.reader.poll();
	assert.equal(t.reader.failure, null);
	assert.equal(t.reader.latest.readAt, t.now);
});

test("a read that's still running blocks another from starting, and callers wait for it", async () => {
	const t = setup();
	let finish;
	t.reader = new HealthReader({
		fetchStatus: () => {
			t.reads++;
			return new Promise((resolve) => (finish = resolve));
		},
		now: () => t.now,
	});
	const first = t.reader.poll();
	t.now += MINUTE;
	const second = t.reader.force();
	assert.equal(t.reads, 1);
	finish(recorded);
	await Promise.all([first, second]);
	assert.equal(t.reader.latest.status.indicator, "none");
});
