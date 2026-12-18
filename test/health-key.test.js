import { test } from "node:test";
import assert from "node:assert/strict";
import { HealthKey } from "../src/health-key.js";
import { read } from "./read-face.js";

const now = new Date(2026, 11, 18, 10, 0, 0).getTime();
const MINUTE = 60_000;
const GREEN = "#57AB5A";
const AMBER = "#E3B341";
const RED = "#E5534B";
const GREY = "#9B9893";

/** A good read of the status page, taken at `readAt`. */
const reading = (indicator, description, readAt = now) => ({ status: { indicator, description }, readAt });

/** What a key shows at `at` after one read. */
function faceFor(r, at = now) {
	const key = new HealthKey();
	key.update(r);
	return read(key.face(at));
}

test("before the first good read the key shows no data", () => {
	const face = read(new HealthKey().face(now));
	assert.equal(face.title, "SERVICE");
	assert.equal(face.headline, "—");
	assert.equal(face.headlineColor, GREY);
	assert.equal(face.detail, "no data");
});

test("no incident shows a green OK", () => {
	const face = faceFor(reading("none", "All Systems Operational"));
	assert.equal(face.headline, "OK");
	assert.equal(face.headlineColor, GREEN);
	assert.equal(face.detail, "operational");
});

test("a minor incident is amber; major and critical are red; each with its description", () => {
	const minor = faceFor(reading("minor", "Partially Degraded Service"));
	assert.equal(minor.headline, "minor");
	assert.equal(minor.headlineColor, AMBER);
	assert.equal(minor.detail, "Partially Degra…");

	const major = faceFor(reading("major", "Partial System Outage"));
	assert.equal(major.headline, "major");
	assert.equal(major.headlineColor, RED);
	assert.equal(major.detail, "Partial System …");

	const critical = faceFor(reading("critical", "Major Outage"));
	assert.equal(critical.headline, "critical");
	assert.equal(critical.headlineColor, RED);
	assert.equal(critical.detail, "Major Outage");
});

test("an indicator the page didn't use before shows amber, by its own name", () => {
	const face = faceFor(reading("maintenance", "Scheduled Maintenance"));
	assert.equal(face.headline, "mainten…");
	assert.equal(face.headlineColor, AMBER);
});

test("a status more than 15 minutes old shows no data", () => {
	const r = reading("major", "Partial System Outage");
	assert.equal(faceFor(r, now + 15 * MINUTE).headline, "major");
	const stale = faceFor(r, now + 15 * MINUTE + 1);
	assert.equal(stale.headline, "—");
	assert.equal(stale.detail, "no data");
});

test("going from no incident to any incident alerts once", () => {
	const key = new HealthKey();
	assert.equal(key.update(reading("none", "")).alert, false);
	const incident = reading("minor", "Degraded");
	assert.equal(key.update(incident).alert, true);
	// The same read again, or a worse one, doesn't alert again.
	assert.equal(key.update(incident).alert, false);
	assert.equal(key.update(reading("major", "Outage")).alert, false);
	// Back to no incident, then a new one, alerts again.
	assert.equal(key.update(reading("none", "")).alert, false);
	assert.equal(key.update(reading("critical", "Outage")).alert, true);
});

test("an incident already on at the first read doesn't alert, and no read changes nothing", () => {
	const key = new HealthKey();
	assert.equal(key.update(null).alert, false);
	assert.equal(key.update(reading("major", "Outage")).alert, false);
	assert.equal(key.update(null).alert, false);
	assert.equal(read(key.face(now)).headline, "major");
});
