import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { UsageReader } from "../src/usage-reader.js";

const recorded = readFileSync(new URL("./fixtures/usage-report.jsonl", import.meta.url), "utf8");
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/**
 * A reader with a clock the test moves and a stand-in for starting Claude
 * Code. `launches` counts the starts; each one resolves with `output`, or
 * rejects if `output` is an Error.
 */
function setup(output = recorded) {
	const t = { now: new Date(2026, 11, 7, 10, 0, 0).getTime(), launches: 0, output };
	const launch = async () => {
		t.launches++;
		if (t.output instanceof Error) throw t.output;
		return t.output;
	};
	t.reader = new UsageReader({ launch, now: () => t.now });
	return t;
}

test("the first poll reads, and the figures carry the time they were read", async () => {
	const t = setup();
	assert.equal(t.reader.latest, null);
	await t.reader.poll();
	assert.equal(t.launches, 1);
	assert.equal(t.reader.latest.readAt, t.now);
	assert.equal(t.reader.latest.report.fiveHour.left, 84);
	assert.equal(t.reader.failure, null);
});

test("polling reads again only once 5 minutes have passed", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += 4 * MINUTE + 59 * SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 1);
	t.now += SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 2);
	assert.equal(t.reader.latest.readAt, t.now);
});

test("forcing reads straight away, but not twice within 30 seconds", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += MINUTE;
	await t.reader.force();
	assert.equal(t.launches, 2);
	t.now += 29 * SECOND;
	await t.reader.force();
	assert.equal(t.launches, 2);
	t.now += SECOND;
	await t.reader.force();
	assert.equal(t.launches, 3);
});

test("a forced read isn't allowed within 30 seconds of a polled one either", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += 10 * SECOND;
	await t.reader.force();
	assert.equal(t.launches, 1);
});

test("a forced read pushes the next polled one back 5 minutes", async () => {
	const t = setup();
	await t.reader.poll();
	t.now += 4 * MINUTE;
	await t.reader.force();
	t.now += 4 * MINUTE;
	await t.reader.poll();
	assert.equal(t.launches, 2);
});

test("a read that's still running blocks another from starting, and callers wait for it", async () => {
	const t = { now: 0, launches: 0 };
	let finish;
	const launch = () => {
		t.launches++;
		return new Promise((resolve) => (finish = resolve));
	};
	const reader = new UsageReader({ launch, now: () => t.now });

	const first = reader.poll();
	t.now += 6 * MINUTE; // Long enough that both rules would otherwise allow a read.
	let secondDone = false;
	const second = reader.poll().then(() => (secondDone = true));
	const third = reader.force();
	await Promise.resolve();
	assert.equal(t.launches, 1);
	assert.equal(secondDone, false);

	finish(recorded);
	await Promise.all([first, second, third]);
	assert.equal(t.launches, 1);
	assert.equal(reader.latest.report.weekly.left, 79);
});

test("a failed read leaves the last good figures in place and says why it failed", async () => {
	const t = setup();
	await t.reader.poll();
	const good = t.reader.latest;

	t.output = new Error("exited with code 1");
	t.now += 5 * MINUTE;
	await t.reader.poll(); // Doesn't throw.
	assert.equal(t.reader.latest, good);
	assert.equal(t.reader.failure, "failed");

	// A failed read counts toward the 5 minutes like any other.
	t.output = recorded;
	t.now += MINUTE;
	await t.reader.poll();
	assert.equal(t.launches, 2);

	t.now += 4 * MINUTE;
	await t.reader.poll();
	assert.equal(t.reader.latest.readAt, t.now);
	assert.equal(t.reader.failure, null);
});

test("Claude Code not being found is a failed read with its own reason", async () => {
	const t = setup(Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" }));
	await t.reader.poll();
	assert.equal(t.reader.latest, null);
	assert.equal(t.reader.failure, "notFound");
});

test("output with no usage limits in it is a failed read", async () => {
	const t = setup();
	await t.reader.poll();
	const good = t.reader.latest;
	t.output = "Error: not logged in\n";
	t.now += 5 * MINUTE;
	await t.reader.poll();
	assert.equal(t.reader.latest, good);
	assert.equal(t.reader.failure, "noLimits");
});

// What Claude Code prints when its own fetch of the limits came back without
// them: a report whose list of limits is null. Seen on 5 of 11 fresh reads
// on 2026-12-07 (docs/research/plan-usage-data-sources.md, section 8).
const emptyReport = JSON.stringify({ type: "assistant", usage_report: { rate_limits: { limits: null, extra_usage: null } } });

test("a report with no limits in it is read again after 65 seconds, not 5 minutes", async () => {
	const t = setup(emptyReport);
	await t.reader.poll();
	assert.equal(t.reader.failure, "noLimits");

	t.now += 64 * SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 1);

	t.output = recorded;
	t.now += SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 2);
	assert.equal(t.reader.failure, null);

	// Back to every 5 minutes once a read has worked.
	t.now += 65 * SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 2);
});

test("after three quick retries in a row it goes back to every 5 minutes", async () => {
	const t = setup(emptyReport);
	await t.reader.poll();
	for (let retry = 1; retry <= 3; retry++) {
		t.now += 65 * SECOND;
		await t.reader.poll();
		assert.equal(t.launches, 1 + retry);
	}
	t.now += 65 * SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 4);
	t.now += 5 * MINUTE - 65 * SECOND;
	await t.reader.poll();
	assert.equal(t.launches, 5);
});

test("other failures aren't retried early", async () => {
	for (const error of [new Error("exited with code 1"), Object.assign(new Error("spawn claude ENOENT"), { code: "ENOENT" })]) {
		const t = setup(error);
		await t.reader.poll();
		t.now += 65 * SECOND;
		await t.reader.poll();
		assert.equal(t.launches, 1);
	}
});
