import { test } from "node:test";
import assert from "node:assert/strict";
import { UsageKey, pace } from "../src/usage-key.js";
import { read } from "./read-face.js";

// A Monday morning, local time.
const now = new Date(2026, 11, 7, 10, 16, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const GREEN = "#57AB5A";
const AMBER = "#E3B341";
const RED = "#E5534B";
const GREY = "#9B9893";

/** A good read taken at `readAt`, with a figure for each limit named. */
function reading(figures, readAt = now) {
	return { report: { fiveHour: null, weekly: null, fable: null, ...figures }, readAt };
}

/** Usage left on a limit whose usage window resets `resetsIn` from now. */
const figure = (left, resetsIn = 2 * HOUR) => ({ left, resetsAt: resetsIn === null ? null : now + resetsIn });

/** What a key with these settings shows at `at`, after one read of `figures`. */
function faceFor(figures, settings, { at = now, readAt = now } = {}) {
	const key = new UsageKey();
	key.update(reading(figures, readAt));
	return read(key.face(settings, at));
}

test("a key with no saved setting shows the 5-hour limit", () => {
	const figures = { fiveHour: figure(84, 2 * HOUR + 14 * MINUTE), weekly: figure(79), fable: figure(64) };
	for (const settings of [undefined, {}, { limit: "nonsense" }]) {
		const face = faceFor(figures, settings);
		assert.equal(face.title, "5H LEFT");
		assert.equal(face.headline, "84%");
		assert.equal(face.detail, "2h 14m");
	}
});

test("each Limit setting shows its own label and figure", () => {
	const figures = { fiveHour: figure(84), weekly: figure(79), fable: figure(64) };
	const shown = (limit) => {
		const face = faceFor(figures, { limit });
		return [face.title, face.headline];
	};
	assert.deepEqual(shown("fiveHour"), ["5H LEFT", "84%"]);
	assert.deepEqual(shown("weekly"), ["WEEK LEFT", "79%"]);
	assert.deepEqual(shown("fable"), ["FABLE LEFT", "64%"]);
});

test("the bar drains with usage left", () => {
	// The bar is 112px wide when full.
	assert.equal(faceFor({ fiveHour: figure(100) }).barWidth, 112);
	assert.equal(faceFor({ fiveHour: figure(75) }).barWidth, 84);
	assert.equal(faceFor({ fiveHour: figure(50) }).barWidth, 56);
});

test("the bar is green above 25% left, amber from 25% and red from 10%", () => {
	const color = (left) => faceFor({ fiveHour: figure(left) }).barColor;
	assert.equal(color(26), GREEN);
	assert.equal(color(25), AMBER);
	assert.equal(color(11), AMBER);
	assert.equal(color(10), RED);
	assert.equal(color(0), RED);
});

test("the thresholds are the same on every limit", () => {
	const figures = { fiveHour: figure(25), weekly: figure(10), fable: figure(26) };
	assert.equal(faceFor(figures, { limit: "fiveHour" }).barColor, AMBER);
	assert.equal(faceFor(figures, { limit: "weekly" }).barColor, RED);
	assert.equal(faceFor(figures, { limit: "fable" }).barColor, GREEN);
});

test("a limit that has been reached shows 0% in red with its reset time", () => {
	const face = faceFor({ fiveHour: figure(0, 47 * MINUTE) });
	assert.equal(face.headline, "0%");
	assert.equal(face.barColor, RED);
	assert.equal(face.detail, "47m");
});

test("a reset under a day away is a countdown; further away it's a weekday and local time", () => {
	const detail = (resetsAt) => {
		const key = new UsageKey();
		key.update(reading({ weekly: { left: 79, resetsAt } }));
		return read(key.face({ limit: "weekly" }, now)).detail;
	};
	assert.equal(detail(now + 23 * HOUR + 59 * MINUTE), "23h 59m");
	assert.equal(detail(now + 24 * HOUR), "Tue 10:16");
	assert.equal(detail(new Date(2026, 11, 9, 16, 0).getTime()), "Wed 16:00");
	assert.equal(detail(new Date(2026, 11, 10, 9, 5).getTime()), "Thu 09:05");
});

test("a limit with no reset time leaves the bottom line empty", () => {
	const face = faceFor({ fiveHour: figure(100, null) });
	assert.equal(face.headline, "100%");
	assert.equal(face.detail, "");
});

test("before any figure arrives the key shows no data, under its limit's label", () => {
	const key = new UsageKey();
	const blank = (settings) => {
		const face = read(key.face(settings, now));
		return [face.title, face.headline, face.detail];
	};
	assert.deepEqual(blank({}), ["5H LEFT", "—", "no data"]);
	key.update(null);
	assert.deepEqual(blank({ limit: "weekly" }), ["WEEK LEFT", "—", "no data"]);
	assert.deepEqual(blank({ limit: "fable" }), ["FABLE LEFT", "—", "no data"]);
});

test("an account with no Fable limit says so on a Fable key", () => {
	const figures = { fiveHour: figure(84), weekly: figure(79) };
	const face = faceFor(figures, { limit: "fable" });
	assert.deepEqual([face.title, face.headline, face.detail], ["FABLE LEFT", "—", "no Fable limit"]);
});

test("a good read that's missing another limit shows no data for it", () => {
	const face = faceFor({ weekly: figure(79) }, { limit: "fiveHour" });
	assert.deepEqual([face.headline, face.detail], ["—", "no data"]);
});

test("a figure older than 15 minutes goes grey and shows its age", () => {
	const figures = { fiveHour: figure(8) };
	const fresh = faceFor(figures, {}, { readAt: now - 15 * MINUTE });
	assert.deepEqual([fresh.headline, fresh.headlineColor, fresh.barColor], ["8%", "#FFFFFF", RED]);
	assert.equal(fresh.detail, "2h 00m");

	const stale = faceFor(figures, {}, { readAt: now - 20 * MINUTE });
	assert.deepEqual([stale.headline, stale.headlineColor, stale.barColor], ["8%", GREY, GREY]);
	assert.equal(stale.detail, "stale · 20m");
	// The bar keeps its length; only the color goes.
	assert.equal(stale.barWidth, fresh.barWidth);
});

test("once a figure's reset time passes with no fresh read, the key shows no data", () => {
	const figures = { fiveHour: figure(40, 10 * MINUTE) };
	const at = (ms) => faceFor(figures, {}, { at: now + ms });
	assert.equal(at(9 * MINUTE).headline, "40%");
	assert.deepEqual([at(10 * MINUTE).headline, at(10 * MINUTE).detail], ["—", "no data"]);
	// An hour on it's long stale as well, but no data wins.
	assert.deepEqual([at(HOUR).headline, at(HOUR).detail], ["—", "no data"]);
});

test("a read that reports a reset time already past has nothing current to show", () => {
	// The report can lag a usage window that has just ended. Its figure belongs
	// to that ended window, so it isn't shown.
	const key = new UsageKey();
	key.update(reading({ fiveHour: { left: 3, resetsAt: now - MINUTE } }, now));
	const face = read(key.face({}, now));
	assert.deepEqual([face.headline, face.detail], ["—", "no data"]);
});

test("the last half minute before a reset is a day away still reads as a weekday", () => {
	// A countdown rounds to the minute, and this one would round to 24h 00m.
	const key = new UsageKey();
	key.update(reading({ weekly: { left: 79, resetsAt: now + 24 * 60 * MINUTE } }));
	assert.equal(read(key.face({ limit: "weekly" }, now + 20_000)).detail, "Tue 10:16");
	assert.equal(read(key.face({ limit: "weekly" }, now + 40_000)).detail, "23h 59m");
});

/** Feeds a key one read after another and returns the alerts each raised. */
function alertsFor(...readings) {
	const key = new UsageKey();
	return readings.map((r) => key.update(r).alerts);
}

test("a limit crossing to 10% left alerts, once", () => {
	assert.deepEqual(
		alertsFor(reading({ fiveHour: figure(11) }), reading({ fiveHour: figure(10) }), reading({ fiveHour: figure(6) })),
		[[], ["fiveHour"], []],
	);
});

test("the first figure after startup doesn't alert, even at 10% left or below", () => {
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(4), weekly: figure(10) })), [[]]);
});

test("only the limit that crossed is named", () => {
	const before = reading({ fiveHour: figure(50), weekly: figure(12), fable: figure(9) });
	const after = reading({ fiveHour: figure(45), weekly: figure(9), fable: figure(7) });
	assert.deepEqual(alertsFor(before, after), [[], ["weekly"]]);
});

test("a new usage window clears the red without alerting, and can alert again later", () => {
	const key = new UsageKey();
	key.update(reading({ fiveHour: figure(15, HOUR) }));
	assert.deepEqual(key.update(reading({ fiveHour: figure(5, HOUR) })).alerts, ["fiveHour"]);
	// The next usage window: a later reset time, and nothing used yet.
	assert.deepEqual(key.update(reading({ fiveHour: figure(100, 6 * HOUR) })).alerts, []);
	assert.equal(read(key.face({}, now)).barColor, GREEN);
	assert.deepEqual(key.update(reading({ fiveHour: figure(9, 6 * HOUR) })).alerts, ["fiveHour"]);
});

test("a figure from a different usage window isn't a crossing", () => {
	// Low in a new usage window straight away, e.g. after heavy use elsewhere.
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(60, HOUR) }), reading({ fiveHour: figure(8, 6 * HOUR) })), [[], []]);
});

test("a gap with no figure doesn't hide a crossing", () => {
	const low = reading({ fiveHour: figure(8), weekly: figure(50) });
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(20) }), null, low), [[], [], ["fiveHour"]]);
	// The same, when a good read simply leaves the limit out.
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(20) }), reading({ weekly: figure(50) }), low), [[], [], ["fiveHour"]]);
});

test("limits with no reset time can't be told apart from a new usage window, so they don't alert", () => {
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(20, null) }), reading({ fiveHour: figure(8, null) })), [[], []]);
});

test("seeing the same read again doesn't alert again", () => {
	const low = reading({ fiveHour: figure(8) });
	assert.deepEqual(alertsFor(reading({ fiveHour: figure(20) }), low, low, low), [[], ["fiveHour"], [], []]);
});

test("a gap with no figure leaves the last one on the key", () => {
	const key = new UsageKey();
	key.update(reading({ fiveHour: figure(84) }));
	key.update(null);
	assert.equal(read(key.face({}, now)).headline, "84%");
});

const DAY = 24 * HOUR;
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.01, `${actual} is not about ${expected}`);

test("pace is the share of the usage window that has passed", () => {
	near(pace("fiveHour", now + 5 * HOUR, now), 0);
	near(pace("fiveHour", now + 2.5 * HOUR, now), 0.5);
	near(pace("fiveHour", now + HOUR, now), 0.8);
	near(pace("weekly", now + 7 * DAY, now), 0);
	near(pace("weekly", now + 3.5 * DAY, now), 0.5);
	near(pace("fable", now + 1.75 * DAY, now), 0.75);
});

test("pace stays within 0 and 1, and is unknown without a reset time", () => {
	assert.equal(pace("fiveHour", now + 6 * HOUR, now), 0, "a reset further off than the window is long");
	assert.equal(pace("fiveHour", now - MINUTE, now), 1);
	assert.equal(pace("weekly", null, now), null);
});

test("the tick sits where usage left equals the share of the window still to come", () => {
	// Two hours into the 5-hour window: on pace means at least 60% left.
	near(faceFor({ fiveHour: figure(84, 3 * HOUR) }).tick, 0.6);
	// A day and a half into the week: on pace means at least about 79% left.
	near(faceFor({ weekly: figure(22, 5.5 * DAY) }, { limit: "weekly" }).tick, 5.5 / 7);
});

test("the tick shows on every bar color", () => {
	for (const left of [84, 22, 7]) assert.notEqual(faceFor({ fiveHour: figure(left) }).tick, null);
});

test("no tick without a reset time, or once the figure is stale", () => {
	assert.equal(faceFor({ fiveHour: figure(84, null) }).tick, null);
	const stale = faceFor({ fiveHour: figure(84, 4 * HOUR) }, {}, { at: now + 20 * MINUTE });
	assert.equal(stale.detail, "stale · 20m");
	assert.equal(stale.tick, null);
});

test("the tick moves between reads as the window passes", () => {
	const key = new UsageKey();
	key.update(reading({ fiveHour: figure(84, 4 * HOUR) }));
	near(read(key.face({}, now)).tick, 0.8);
	near(read(key.face({}, now + 10 * MINUTE)).tick, (4 * HOUR - 10 * MINUTE) / (5 * HOUR));
});
