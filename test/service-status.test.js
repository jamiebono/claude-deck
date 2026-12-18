import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseServiceStatus } from "../src/service-status.js";

// A real read of https://status.claude.com/api/v2/status.json, taken 2026-12-18.
const recorded = readFileSync(new URL("./fixtures/service-status.json", import.meta.url), "utf8");

/** A status page answer in the same shape, with the indicator and description given. */
const answer = (indicator, description) =>
	JSON.stringify({ page: { id: "p", name: "Claude" }, status: { indicator, description } });

test("a real read gives the indicator and its description", () => {
	assert.deepEqual(parseServiceStatus(recorded), { indicator: "none", description: "All Systems Operational" });
});

test("an incident's indicator and description come through as they are", () => {
	assert.deepEqual(parseServiceStatus(answer("major", "Partial System Outage")), {
		indicator: "major",
		description: "Partial System Outage",
	});
});

test("anything that isn't a status page answer gives null", () => {
	for (const text of ["", "not json", "null", "{}", '{"status":{}}', answer(42, "x"), answer("", "x"), "<html>oops</html>"]) {
		assert.equal(parseServiceStatus(text), null, text);
	}
});

test("a missing description is an empty one", () => {
	assert.deepEqual(parseServiceStatus(answer("minor", undefined)), { indicator: "minor", description: "" });
});
