import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLine, summarize } from "../src/stats.js";
import { ContextKey } from "../src/context-key.js";
import { wrapLines } from "../src/render.js";
import { read } from "./read-face.js";

const now = new Date(2026, 10, 30, 14, 30, 0).getTime();
const GREEN = "#57AB5A";
const AMBER = "#E3B341";
const RED = "#E5534B";

/** Stats for one main-conversation record using `used` context tokens. */
function stats(used, { model = "claude-opus-5-5", session = "s1", idleMs = 0, cwd = "C:\\work\\demo" } = {}) {
	const line = JSON.stringify({
		type: "assistant",
		timestamp: new Date(now - idleMs).toISOString(),
		requestId: "r",
		sessionId: session,
		cwd,
		isSidechain: false,
		message: {
			id: "m",
			model,
			usage: { input_tokens: 1, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: used - 1 },
		},
	});
	return summarize([parseLine(line)], now);
}

function faceFor(used, opts, settings = {}) {
	const key = new ContextKey();
	key.update(stats(used, opts));
	return read(key.face({ view: "smartZone", ...settings }));
}

test("colors follow the smart zone: green, amber from 120k, red from 150k", () => {
	assert.equal(faceFor(119_999).barColor, GREEN);
	assert.equal(faceFor(120_000).barColor, AMBER);
	assert.equal(faceFor(149_999).barColor, AMBER);
	assert.equal(faceFor(150_000).barColor, RED);
});

test("the bands don't move on a 1M context window", () => {
	const at = (used) => faceFor(used, { model: "claude-opus-5-5[1m]" }).barColor;
	assert.equal(at(119_999), GREEN);
	assert.equal(at(120_000), AMBER);
	assert.equal(at(149_999), AMBER);
	assert.equal(at(150_000), RED);
});

test("the headline shows tokens left in the smart zone, or how far over it", () => {
	assert.equal(faceFor(112_000).headline, "38k left");
	assert.equal(faceFor(172_000).headline, "+22k");
	assert.equal(faceFor(150_000).headline, "+0k");
});

test("under a thousand tokens either side of the edge reads as <1k", () => {
	assert.equal(faceFor(149_001).headline, "<1k left");
	assert.equal(faceFor(149_000).headline, "1.0k left");
	assert.equal(faceFor(150_999).headline, "+<1k");
	assert.equal(faceFor(151_000).headline, "+1.0k");
});

test("the bar is scaled to the smart zone, and full once past it", () => {
	// The bar is 112px wide when full.
	assert.equal(faceFor(75_000).barWidth, 56);
	assert.equal(faceFor(112_500).barWidth, 84);
	assert.equal(faceFor(150_000).barWidth, 112);
	assert.equal(faceFor(400_000).barWidth, 112);
});

test("the detail line shows used/context window, with the idle marker", () => {
	assert.equal(faceFor(112_000, { model: "claude-opus-5-5[1m]" }).detail, "112k/1M");
	assert.equal(faceFor(112_000, { idleMs: 11 * 60_000 }).detail, "112k/1M · idle");
	assert.equal(faceFor(112_000).title, "demo");
});

test("with no context the empty state renders", () => {
	const key = new ContextKey();
	assert.equal(read(key.face({ view: "smartZone" })).headline, "—");
	key.update(summarize([], now));
	const face = read(key.face({ view: "smartZone" }));
	assert.equal(face.title, "CONTEXT");
	assert.equal(face.headline, "—");
	assert.equal(face.detail, "no session");
});

test("an unknown or missing view falls back to the smart zone", () => {
	const key = new ContextKey();
	key.update(stats(112_000));
	assert.equal(read(key.face()).headline, "38k left");
	assert.equal(read(key.face({ view: "nonsense" })).headline, "38k left");
});

test("the project name is escaped", () => {
	const key = new ContextKey();
	key.update(stats(112_000, { cwd: "C:\\work\\a<b>" }));
	const face = key.face({ view: "smartZone" });
	assert.ok(!decodeURIComponent(face.split(",")[1]).includes("a<b>"), "raw < must not reach the SVG");
	assert.equal(read(face).title, "a<b>");
});

test("a session leaving the smart zone alerts", () => {
	const key = new ContextKey();
	key.update(stats(149_999));
	assert.deepEqual(key.update(stats(150_000)).alerts, ["s1"]);
});

test("switching to another session already past the smart zone doesn't alert", () => {
	const key = new ContextKey();
	key.update(stats(100_000, { session: "s1" }));
	assert.deepEqual(key.update(stats(170_000, { session: "s2" })).alerts, []);
});

test("the first update after startup doesn't alert, even past the smart zone", () => {
	assert.deepEqual(new ContextKey().update(stats(170_000)).alerts, []);
});

test("staying past the smart zone alerts only once", () => {
	const key = new ContextKey();
	key.update(stats(140_000));
	assert.deepEqual(key.update(stats(155_000)).alerts, ["s1"]);
	assert.deepEqual(key.update(stats(160_000)).alerts, []);
	assert.deepEqual(key.update(stats(150_000)).alerts, []);
});

test("dropping back into the smart zone, e.g. after /compact, and leaving again alerts again", () => {
	const key = new ContextKey();
	key.update(stats(140_000));
	key.update(stats(155_000));
	assert.deepEqual(key.update(stats(40_000)).alerts, []);
	assert.deepEqual(key.update(stats(150_000)).alerts, ["s1"]);
});

test("no context doesn't alert", () => {
	const key = new ContextKey();
	key.update(stats(140_000));
	assert.deepEqual(key.update(summarize([], now)).alerts, []);
	assert.deepEqual(key.update(undefined).alerts, []);
});

test("a gap with no context doesn't hide the session leaving the smart zone", () => {
	const key = new ContextKey();
	key.update(stats(140_000));
	key.update(summarize([], now));
	assert.deepEqual(key.update(stats(170_000)).alerts, ["s1"]);
});

test("sessions without an ID can't be told apart, so they don't alert", () => {
	const key = new ContextKey();
	key.update(stats(140_000, { session: "" }));
	assert.deepEqual(key.update(stats(170_000, { session: "" })).alerts, []);
});

function windowFaceFor(used, opts, settings = {}) {
	const key = new ContextKey();
	key.update(stats(used, opts));
	return read(key.face({ view: "contextWindow", ...settings }));
}

test("the context window view shows percent of the context window, with the bar filled to match", () => {
	const face = windowFaceFor(250_000);
	assert.equal(face.headline, "25%");
	assert.equal(face.barWidth, 28); // a quarter of the 112px bar
});

test("the context window view is still colored by the smart zone, so 15% of 1M is red", () => {
	const at = (used) => windowFaceFor(used, { model: "claude-opus-5-5[1m]" });
	assert.deepEqual([at(150_000).headline, at(150_000).barColor], ["15%", RED]);
	assert.deepEqual([at(120_000).headline, at(120_000).barColor], ["12%", AMBER]);
	assert.equal(at(119_999).barColor, GREEN);
});

test("the context window view keeps the project and detail line", () => {
	const face = windowFaceFor(112_000, { model: "claude-opus-5-5[1m]", idleMs: 11 * 60_000 });
	assert.equal(face.title, "demo");
	assert.equal(face.detail, "112k/1M · idle");
});

test("with no context window setting, a session is measured against 1M", () => {
	const face = windowFaceFor(150_000);
	assert.equal(face.headline, "15%");
	assert.equal(face.detail, "150k/1M");
});

test("set to 200k, a session is measured against 200k", () => {
	const face = windowFaceFor(150_000, {}, { contextWindow: "200k" });
	assert.equal(face.headline, "75%");
	assert.equal(face.detail, "150k/200k");
});

test("past 200k a session can't have a 200k context window, whatever the setting", () => {
	const face = windowFaceFor(250_000, {}, { contextWindow: "200k" });
	assert.equal(face.headline, "25%");
	assert.equal(face.detail, "250k/1M");
});

test("set to 200k, a [1m] model tag doesn't change it", () => {
	const face = windowFaceFor(150_000, { model: "claude-opus-5-5[1m]" }, { contextWindow: "200k" });
	assert.equal(face.detail, "150k/200k");
});

test("set to Auto, the old guess applies: 1M only for a [1m] model or past 200k", () => {
	const auto = (used, model) => windowFaceFor(used, { model }, { contextWindow: "auto" }).detail;
	assert.equal(auto(150_000, "claude-opus-5-5"), "150k/200k");
	assert.equal(auto(150_000, "claude-opus-5-5[1m]"), "150k/1M");
	assert.equal(auto(250_000, "claude-opus-5-5"), "250k/1M");
});

test("an unknown context window setting falls back to 1M", () => {
	assert.equal(windowFaceFor(150_000, {}, { contextWindow: "nonsense" }).detail, "150k/1M");
});

test("two keys on the same session can measure it against different context windows", () => {
	const key = new ContextKey();
	key.update(stats(150_000));
	assert.equal(read(key.face({ view: "contextWindow", contextWindow: "1m" })).headline, "15%");
	assert.equal(read(key.face({ view: "contextWindow", contextWindow: "200k" })).headline, "75%");
});

test("the context window setting doesn't move the smart zone colors", () => {
	for (const contextWindow of ["1m", "200k", "auto"]) {
		assert.equal(faceFor(119_999, {}, { contextWindow }).barColor, GREEN);
		assert.equal(faceFor(120_000, {}, { contextWindow }).barColor, AMBER);
		assert.equal(faceFor(150_000, {}, { contextWindow }).barColor, RED);
	}
});

test("exactly 200k still fits a 200k context window", () => {
	const face = windowFaceFor(200_000, {}, { contextWindow: "200k" });
	assert.equal(face.headline, "100%");
	assert.equal(face.detail, "200k/200k");
});

test("wrapLines breaks at spaces, keeps a short title on one line, and cuts the overflow with …", () => {
	assert.deepEqual(wrapLines("Fix tests", 17, 2), ["Fix tests"]);
	assert.deepEqual(wrapLines("Add session titles to the key", 17, 2), ["Add session", "titles to the key"]);
	const cut = wrapLines("Show which session the Session Context key is tracking", 17, 2);
	assert.equal(cut.length, 2);
	assert.equal(cut[0], "Show which");
	assert.ok(cut[1].endsWith("…") && cut[1].length <= 17, cut[1]);
	// A word longer than a line is broken, not dropped.
	assert.deepEqual(wrapLines("supercalifragilisticexpialidocious", 17, 2), ["supercalifragilis", "ticexpialidocious"]);
});

/** Stats whose session has `title`. */
const titled = (title) => {
	const s = stats(47_000);
	s.context.title = title;
	return s;
};

test("the key shows the session title on up to two lines, in place of the project", () => {
	const key = new ContextKey();
	key.update(titled("Approvals from the deck keys"));
	const face = read(key.face());
	assert.deepEqual(face.labelLines, ["Approvals from", "the deck keys"]);
	assert.equal(face.headline, "103k left");
});

test("a title too long for two lines ends with …", () => {
	const key = new ContextKey();
	key.update(titled("Show which session the Session Context key is tracking"));
	const { labelLines } = read(key.face());
	assert.equal(labelLines.length, 2);
	assert.ok(labelLines[1].endsWith("…"));
});

test("a session with no title still shows its project", () => {
	const key = new ContextKey();
	key.update(titled(""));
	const face = read(key.face());
	assert.equal(face.title, "demo");
	assert.deepEqual(face.labelLines, ["demo"]);
});

/** The face of a key with a 29-character title and these settings. */
const titledFace = (settings) => {
	const key = new ContextKey();
	key.update(titled("Approvals from the deck keys!"));
	return read(key.face(settings));
};

test("by default the title is medium: 14px on up to two lines of 16 characters", () => {
	const face = titledFace({});
	assert.equal(face.labelSize, 14);
	assert.deepEqual(face.labelLines, ["Approvals from", "the deck keys!"]);
});

test("Title size picks the text size, and how many characters fit on a line", () => {
	const small = titledFace({ titleSize: "small" });
	assert.equal(small.labelSize, 12);
	assert.deepEqual(small.labelLines, ["Approvals from", "the deck keys!"]);
	const large = titledFace({ titleSize: "large" });
	assert.equal(large.labelSize, 16);
	assert.ok(large.labelLines.every((l) => l.length <= 14), large.labelLines.join("|"));
	assert.equal(large.labelLines.length, 2);
});

test("Title lines set to one keeps the title on one line, cut with …", () => {
	const face = titledFace({ titleLines: "1" });
	assert.equal(face.labelLines.length, 1);
	assert.equal(face.labelLines[0], "Approvals from…");
	assert.equal(face.headline, "103k left");
});

test("unknown title settings fall back to medium on two lines", () => {
	const face = titledFace({ titleSize: "huge", titleLines: "7" });
	assert.equal(face.labelSize, 14);
	assert.equal(face.labelLines.length, 2);
});

/** A main-conversation record for `session` using `used` context tokens, `agoMs` ago. */
function record(session, used, { agoMs = 0, cwd = "C:\\work\\demo", id = `${session}-${used}` } = {}) {
	return parseLine(
		JSON.stringify({
			type: "assistant",
			timestamp: new Date(now - agoMs).toISOString(),
			requestId: id,
			sessionId: session,
			cwd,
			isSidechain: false,
			message: { id, model: "claude-opus-5-5", usage: { input_tokens: 0, output_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: used } },
		}),
	);
}

/** Stats for two sessions: "alpha" titled "Older work" at 60k, then "beta" titled "Newest reply" at 140k. */
const twoSessions = ({ alpha = 60_000, beta = 140_000 } = {}) =>
	summarize(
		[record("alpha", alpha, { agoMs: 5 * 60_000, cwd: "C:\\work\\a" }), record("beta", beta, { cwd: "C:\\work\\b" })],
		now,
		new Map([
			["alpha", { custom: "Older work", ai: "" }],
			["beta", { custom: "Newest reply", ai: "" }],
		]),
	);

/** The Session Status board's slots: slot number → session ID. */
const slots = (bySlot) => Object.entries(bySlot).map(([slot, sessionId]) => ({ slot: Number(slot), sessionId }));

test("by default the key follows the latest reply", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "alpha", 2: "beta" }));
	assert.equal(read(key.face()).title, "Newest reply");
	assert.equal(read(key.face({ follow: "latest" })).title, "Newest reply");
});

test("a key following a slot shows that slot's session, even when another session replied later", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "beta", 2: "alpha" }));
	const face = read(key.face({ follow: "2" }));
	assert.equal(face.title, "Older work");
	assert.equal(face.headline, "90k left");
	assert.equal(face.detail, "60k/1M");
});

test("a key following an empty slot shows no session, labelled with its slot, rather than another session", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "alpha" }));
	const face = read(key.face({ follow: "3" }));
	assert.equal(face.title, "SLOT 3");
	assert.equal(face.headline, "—");
	assert.equal(face.detail, "no session");
});

test("a key following a slot whose session has no reply yet says so", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "fresh" }));
	const face = read(key.face({ follow: "1" }));
	assert.equal(face.title, "SLOT 1");
	assert.equal(face.detail, "no reply yet");
});

test("before the first slots arrive, a slot key shows no session", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	assert.equal(read(key.face({ follow: "1" })).detail, "no session");
});

test("an unknown Follow setting follows the latest reply", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "alpha" }));
	for (const follow of ["0", "16", "nonsense", "1.5"]) assert.equal(read(key.face({ follow })).title, "Newest reply", follow);
});

test("a session leaving the smart zone alerts even when another session replied in between", () => {
	const key = new ContextKey();
	key.update(twoSessions({ alpha: 140_000, beta: 50_000 }));
	// beta replied last, so the latest reply is beta's; alpha crossing still counts.
	assert.deepEqual(key.update(twoSessions({ alpha: 160_000, beta: 60_000 })).alerts, ["alpha"]);
});

test("each key flashes for the session it shows: its slot's, or the latest reply's", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "alpha", 2: "beta" }));
	assert.equal(key.shownSession({}), "beta");
	assert.equal(key.shownSession({ follow: "1" }), "alpha");
	assert.equal(key.shownSession({ follow: "2" }), "beta");
	assert.equal(key.shownSession({ follow: "3" }), null);
});

test("a slot's session that replied too long ago for the latest read still shows its last reply, marked idle", () => {
	const key = new ContextKey();
	key.update(twoSessions());
	key.takeSlots(slots({ 1: "alpha" }));
	// The reader no longer has alpha's records, but alpha is still live in slot 1.
	key.update(summarize([record("beta", 145_000)], now));
	const face = read(key.face({ follow: "1" }));
	assert.equal(face.title, "Older work");
	assert.equal(face.headline, "90k left");
	assert.equal(face.detail, "60k/1M · idle");
});
