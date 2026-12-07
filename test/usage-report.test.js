import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseUsageReport } from "../src/usage-report.js";

// What `claude -p "/usage" --output-format stream-json --verbose` printed on
// 2026-12-07 (docs/research/plan-usage-data-sources.md, section 7), trimmed to
// the fields that matter and with its IDs replaced.
const recorded = readFileSync(new URL("./fixtures/usage-report.jsonl", import.meta.url), "utf8");

test("the recorded report gives usage left and a reset time for each limit", () => {
	assert.deepEqual(parseUsageReport(recorded), {
		fiveHour: { left: 84, resetsAt: Date.parse("2026-12-07T12:30:00-05:00") },
		weekly: { left: 79, resetsAt: Date.parse("2026-12-09T16:00:00-05:00") },
		// The Fable row's reset is a second before the weekly one; both round to the minute.
		fable: { left: 64, resetsAt: Date.parse("2026-12-09T16:00:00-05:00") },
	});
});

/** Output shaped like a real read, carrying the given `rate_limits`. */
function output(rateLimits) {
	return [
		JSON.stringify({ type: "system", subtype: "init" }),
		JSON.stringify({ type: "assistant", usage_report: { rate_limits: rateLimits } }),
		JSON.stringify({ type: "result", subtype: "success" }),
	].join("\n");
}

const row = (kind, percent, extra = {}) => ({ kind, percent, resets_at: "2026-12-09T16:00:00-05:00", scope: null, ...extra });

test("an account with no Fable limit gives no Fable figure and keeps the other two", () => {
	const report = parseUsageReport(output({ limits: [row("session", 10), row("weekly_all", 20)] }));
	assert.equal(report.fable, null);
	assert.equal(report.fiveHour.left, 90);
	assert.equal(report.weekly.left, 80);
});

test("a weekly limit for some other model isn't the Fable limit", () => {
	const scoped = row("weekly_scoped", 50, { scope: { model: { display_name: "Opus" }, surface: null } });
	assert.equal(parseUsageReport(output({ limits: [row("session", 10), scoped] })).fable, null);
});

test("output without usage limits is a failed read, not an error", () => {
	// An API key login: the report is there but plan limits don't apply.
	assert.equal(parseUsageReport(output(null)), null);
	assert.equal(parseUsageReport(output({ limits: null })), null);
	// No report line at all.
	assert.equal(parseUsageReport(JSON.stringify({ type: "result", subtype: "success" })), null);
	// Not JSON: an error message, or nothing.
	assert.equal(parseUsageReport("Error: not logged in\n"), null);
	assert.equal(parseUsageReport(""), null);
	assert.equal(parseUsageReport(undefined), null);
});

test("a report that lists no limits is still a good read", () => {
	assert.deepEqual(parseUsageReport(output({ limits: [] })), { fiveHour: null, weekly: null, fable: null });
});

test("a limit with no reset time still gives usage left", () => {
	const report = parseUsageReport(output({ limits: [row("session", 0, { resets_at: null })] }));
	assert.deepEqual(report.fiveHour, { left: 100, resetsAt: null });
});

test("usage left is a whole percent between 0 and 100", () => {
	const left = (percent) => parseUsageReport(output({ limits: [row("session", percent)] })).fiveHour.left;
	assert.equal(left(23.4), 77);
	assert.equal(left(100), 0);
	assert.equal(left(104), 0);
	assert.equal(left(-3), 100);
});

test("rows that aren't what the report promises are skipped, not thrown on", () => {
	const limits = [null, "session", {}, { kind: "session" }, row("weekly_all", 20)];
	assert.deepEqual(parseUsageReport(output({ limits })), {
		fiveHour: null,
		weekly: { left: 80, resetsAt: Date.parse("2026-12-09T16:00:00-05:00") },
		fable: null,
	});
});
