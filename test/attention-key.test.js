import { test } from "node:test";
import assert from "node:assert/strict";
import { AttentionKey, STARTUP_QUIET_MS } from "../src/attention-key.js";
import { read } from "./read-face.js";

const now = new Date(2026, 11, 18, 14, 0, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GREEN = "#57AB5A";
const RED = "#E5534B";

/** One Session Status slot, as SessionBoard's snapshot gives it. */
function slot(n, overrides = {}) {
	return {
		slot: n,
		sessionId: `s${n}`,
		project: `project-${n}`,
		title: `Session ${n}`,
		status: "working",
		need: null,
		since: now - 5 * MINUTE,
		seen: false,
		context: { used: 40_000, model: "m" },
		...overrides,
	};
}

/** A usage read: 5-hour limit `left`% with the window `passed` through. */
const usage = (left, { passed = 0.5, limit = "fiveHour", readAt = now } = {}) => ({
	report: { [limit]: { left, resetsAt: now + (1 - passed) * 5 * HOUR } },
	readAt,
});

const health = (indicator = "none", description = "All Systems Operational") => ({
	reading: { status: { indicator, description }, readAt: now },
	failed: false,
});

/** A key updated once with these sources. */
function keyWith(sources) {
	const key = new AttentionKey();
	key.update({ slots: [], usage: null, health: null, ...sources }, now);
	return key;
}

test("with nothing needing you, the key sums up: live sessions, 5-hour usage left, and its reset", () => {
	const key = keyWith({
		slots: [slot(1), slot(2), slot(3, { status: "done" })],
		usage: usage(95, { passed: 0.1 }),
		health: health(),
	});
	const face = read(key.face({}, now));
	assert.equal(face.title, "2 working · 1 done");
	assert.equal(face.headline, "95%");
	assert.equal(face.barColor, GREEN);
	assert.equal(face.detail, "4h 30m");
});

test("a session that needs you takes the key: its title, what it waits on, and for how long", () => {
	const key = keyWith({
		slots: [slot(1), slot(2, { status: "needs-you", need: "permission-prompt", title: "Ship the release", since: now - 2 * MINUTE })],
		usage: usage(84),
	});
	const face = read(key.face({}, now));
	assert.deepEqual(face.labelLines, ["Ship the release"]);
	assert.equal(face.headline, "approve?");
	assert.equal(face.headlineColor, RED);
	assert.equal(face.detail, "2 · 2m");
	assert.equal(face.badge, null);
});

test("needs you blinks: the lit frame is solid red", () => {
	const key = keyWith({ slots: [slot(1, { status: "needs-you", need: "question" })] });
	assert.equal(read(key.face({ blink: true }, now)).background, RED);
	assert.notEqual(read(key.face({ blink: false }, now)).background, RED);
});

test("the oldest session that needs you comes first, and +N counts everything else waiting", () => {
	const key = keyWith({
		slots: [
			slot(1, { status: "needs-you", title: "Newer", since: now - MINUTE }),
			slot(2, { status: "needs-you", title: "Older", since: now - 9 * MINUTE }),
			slot(3, { context: { used: 170_000, model: "m" } }),
		],
	});
	const face = read(key.face({}, now));
	assert.deepEqual(face.labelLines, ["Older"]);
	assert.equal(face.badge, "+2");
});

const AMBER = "#E3B341";

test("next comes a live session past the smart zone: how far past, in red", () => {
	const key = keyWith({ slots: [slot(1), slot(4, { title: "Big refactor", context: { used: 172_000, model: "m" } })], usage: usage(84) });
	const face = read(key.face({}, now));
	assert.deepEqual(face.labelLines, ["Big refactor"]);
	assert.equal(face.headline, "+22k");
	assert.equal(face.barColor, RED);
	assert.equal(face.detail, "4 · past zone");
});

test("next, a usage limit running low: its usage left, in Usage Left's colors", () => {
	const key = keyWith({ slots: [slot(1)], usage: usage(8, { passed: 0.9 }), health: health("minor", "Elevated errors") });
	const face = read(key.face({}, now));
	assert.equal(face.title, "5H LEFT");
	assert.equal(face.headline, "8%");
	assert.equal(face.barColor, RED);
	assert.equal(face.detail, "low · 30m");
});

test("a usage limit ahead of pace counts too, even with plenty left", () => {
	// 60% left with 70% of the window still to come.
	const face = read(keyWith({ usage: usage(60, { passed: 0.3 }) }).face({}, now));
	assert.equal(face.title, "5H LEFT");
	assert.equal(face.headline, "60%");
	assert.equal(face.detail, "ahead · 3h 30m");
});

test("a stale usage read doesn't count", () => {
	const face = read(keyWith({ usage: usage(8, { readAt: now - 20 * MINUTE }) }).face({}, now));
	assert.equal(face.headline, "OK");
});

test("last, an incident on Claude's status page", () => {
	const face = read(keyWith({ usage: usage(95, { passed: 0.1 }), health: health("major", "Partial System Outage") }).face({}, now));
	assert.equal(face.title, "SERVICE");
	assert.equal(face.headline, "major");
	assert.equal(face.detail, "Partial System …");
});

test("a failed status read older than the stale limit doesn't count", () => {
	const old = { reading: { status: { indicator: "major", description: "x" }, readAt: now - 20 * MINUTE }, failed: true };
	assert.equal(read(keyWith({ health: old }).face({}, now)).headline, "OK");
});

test("a usage limit in Usage Left's amber band counts, even on pace", () => {
	const face = read(keyWith({ usage: usage(20, { passed: 0.95 }) }).face({}, now));
	assert.equal(face.title, "5H LEFT");
	assert.equal(face.barColor, AMBER);
});

test("pressing a session that needs you asks for its slot to be marked seen, as on Session Status", () => {
	const key = keyWith({ slots: [slot(2, { status: "needs-you" })] });
	assert.deepEqual(key.press(now), { acknowledge: 2 });
	// The board marks it seen; the next update drops it.
	key.update({ slots: [slot(2, { status: "needs-you", seen: true })] }, now);
	assert.equal(read(key.face({}, now)).headline, "OK");
});

test("pressing anything else marks it seen and shows the next item", () => {
	const past = slot(1, { context: { used: 170_000, model: "m" } });
	const key = keyWith({ slots: [past], usage: usage(8, { passed: 0.9 }) });
	assert.equal(read(key.face({}, now)).headline, "+20k");
	assert.deepEqual(key.press(now), { acknowledge: null });
	assert.equal(read(key.face({}, now)).headline, "8%");
	key.press(now);
	assert.equal(read(key.face({}, now)).title, "1 working");
});

test("a seen session past the smart zone comes back once it drops under and crosses again", () => {
	const at = (used) => ({ slots: [slot(1, { context: { used, model: "m" } })] });
	const key = new AttentionKey();
	key.update(at(170_000), now);
	key.press(now);
	key.update(at(175_000), now);
	assert.equal(read(key.face({}, now)).title, "1 working");
	key.update(at(40_000), now);
	key.update(at(151_000), now);
	assert.equal(read(key.face({}, now)).headline, "+1.0k");
});

test("a seen usage limit comes back in its next usage window, or when it gets worse", () => {
	const key = keyWith({ usage: usage(60, { passed: 0.3 }) });
	key.press(now);
	assert.equal(read(key.face({}, now)).title, "no sessions");
	// Same window, now low: a different reason to need you.
	key.update({ usage: usage(9, { passed: 0.3 }) }, now);
	assert.equal(read(key.face({}, now)).headline, "9%");
});

test("pressing with nothing to see does nothing but report it", () => {
	assert.equal(keyWith({}).press(now), null);
});

/** After the quiet start, when the key may alert. */
const later = now + STARTUP_QUIET_MS;

test("the key alerts when something new reaches the top, once", () => {
	const key = new AttentionKey();
	assert.equal(key.update({ slots: [slot(1)] }, now).alert, false);
	const waiting = { slots: [slot(1, { status: "needs-you" })] };
	assert.equal(key.update(waiting, later).alert, true);
	assert.equal(key.update(waiting, later).alert, false);
});

test("for a while after starting, what arrives is what was already there, so it doesn't alert", () => {
	const key = new AttentionKey();
	key.update({ slots: [] }, now);
	// The session list and usage arrive a moment after the first update.
	assert.equal(key.update({ slots: [slot(1, { status: "needs-you" })] }, now + 2_000).alert, false);
	assert.equal(key.update({ slots: [slot(1, { status: "needs-you" }), slot(2, { status: "needs-you", since: now })] }, later).alert, false);
});

test("something new but less urgent than what was on top doesn't alert, even when it takes the top", () => {
	const key = new AttentionKey();
	key.update({ slots: [slot(1, { status: "needs-you" })] }, now);
	// In one update the session gets going again and another passes the smart zone.
	assert.equal(key.update({ slots: [slot(1), slot(2, { context: { used: 160_000, model: "m" } })] }, later).alert, false);
});

test("a usage limit hovering at the pace tick alerts once, and stays seen for its usage window", () => {
	const key = new AttentionKey();
	key.update({}, now);
	const ahead = { usage: usage(49, { passed: 0.5 }) };
	const onPace = { usage: usage(49, { passed: 0.5 - 0.02 }) };
	// Same window, as resetsAt moves with passed here: keep it fixed instead.
	onPace.usage.report.fiveHour.resetsAt = ahead.usage.report.fiveHour.resetsAt;
	onPace.usage.report.fiveHour.left = 51;
	assert.equal(key.update(ahead, later).alert, true);
	key.press(later);
	key.update(onPace, later);
	assert.equal(key.update(ahead, later).alert, false);
	assert.equal(read(key.face({}, later)).title, "no sessions");
	// Running low is a new reason, so it alerts and shows again.
	const low = { usage: usage(20, { passed: 0.5 }) };
	assert.equal(key.update(low, later).alert, true);
	assert.equal(read(key.face({}, later)).headline, "20%");
});

test("starting up with something already waiting doesn't alert", () => {
	assert.equal(new AttentionKey().update({ slots: [slot(1, { status: "needs-you" })] }, now).alert, false);
});

test("pressing past an item to one that was already waiting doesn't alert", () => {
	const key = new AttentionKey();
	const sources = { slots: [slot(1, { context: { used: 170_000, model: "m" } })], usage: usage(8, { passed: 0.9 }) };
	key.update(sources, now);
	key.press(now);
	assert.equal(key.update(sources, now).alert, false);
});

test("something new that isn't the most urgent doesn't alert; it adds to the count", () => {
	const key = new AttentionKey();
	key.update({ slots: [slot(1, { status: "needs-you" })] }, now);
	const more = { slots: [slot(1, { status: "needs-you" }), slot(2, { context: { used: 160_000, model: "m" } })] };
	assert.equal(key.update(more, later).alert, false);
	assert.equal(read(key.face({}, now)).badge, "+1");
});

test("a session that needs you keeps its own smart-zone bar, as on Session Status", () => {
	const face = read(keyWith({ slots: [slot(1, { status: "needs-you", context: { used: 40_000, model: "m" } })] }).face({ blink: true }, now));
	assert.equal(face.barColor, GREEN);
});

test("a summary too long for one line breaks between statuses, onto two", () => {
	const slots = [slot(1, { status: "needs-you", seen: true }), slot(2), slot(3), slot(4, { status: "done" })];
	const face = read(keyWith({ slots }).face({}, now));
	assert.deepEqual(face.labelLines, ["1 need you", "2 working · 1 done"]);
});
