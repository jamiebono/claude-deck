import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, appendFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseLine, summarize, TranscriptReader } from "../src/stats.js";
import { formatDuration, formatTokens, renderToday, renderWindow } from "../src/render.js";

const HOUR = 3_600_000;
// A fixed local "now": 14:30 today.
const now = (() => {
	const d = new Date(2026, 10, 30, 14, 30, 0);
	return d.getTime();
})();

function line({ ts, id = String(Math.random()), req = "r", session = "s1", cwd = "C:\\work\\demo", model = "claude-opus-5-5", sidechain = false, input = 10, output = 100, cacheCreate = 0, cacheRead = 0 }) {
	return JSON.stringify({
		type: "assistant",
		timestamp: new Date(ts).toISOString(),
		requestId: req,
		sessionId: session,
		cwd,
		isSidechain: sidechain,
		message: {
			id,
			model,
			usage: { input_tokens: input, output_tokens: output, cache_creation_input_tokens: cacheCreate, cache_read_input_tokens: cacheRead },
		},
	});
}

const rec = (opts) => parseLine(line(opts));

test("parseLine ignores non-assistant and broken lines", () => {
	assert.equal(parseLine('{"type":"user","message":{"content":"hi"}}'), null);
	assert.equal(parseLine("not json with \"usage\""), null);
	assert.equal(parseLine(""), null);
	assert.equal(rec({ ts: now }).output, 100);
});

test("summarize de-duplicates streamed copies of one response", () => {
	const a = rec({ ts: now - HOUR, id: "m1", req: "q1" });
	const s = summarize([a, { ...a }, rec({ ts: now - HOUR, id: "m2", req: "q2" })], now);
	assert.equal(s.today.requests, 2);
	assert.equal(s.today.tokens, 220);
});

test("today excludes messages before local midnight", () => {
	const s = summarize([rec({ ts: now - 15 * HOUR }), rec({ ts: now - HOUR })], now);
	assert.equal(s.today.requests, 1);
});

test("context uses the latest main-thread message, not subagents", () => {
	const s = summarize(
		[
			rec({ ts: now - 120_000, input: 5, cacheRead: 99_995, cwd: "C:\\work\\alpha" }),
			rec({ ts: now - 60_000, input: 1, cacheRead: 10, sidechain: true, cwd: "C:\\work\\beta" }),
		],
		now,
	);
	assert.equal(s.context.used, 100_000);
	assert.equal(s.context.project, "alpha");
});

test("context is named after the folder the session started in", () => {
	const s = summarize(
		[rec({ ts: now - 120_000, cwd: "C:\\work\\alpha" }), rec({ ts: now - 60_000, cwd: "C:\\work\\alpha\\dist" })],
		now,
	);
	assert.equal(s.context.project, "alpha");
});

test("5h window starts on the hour of its first message", () => {
	// First message 13:20 → window 13:00–18:00, so 3h30m left at 14:30.
	const s = summarize([rec({ ts: now - 70 * 60_000 }), rec({ ts: now - 10 * 60_000 })], now);
	assert.equal(s.window.msLeft, 3.5 * HOUR);
	assert.equal(s.window.requests, 2);
});

test("a new window starts after the previous one runs out", () => {
	// 08:10 starts 08:00–13:00; 13:40 is past it, so a new window 13:00–18:00.
	const s = summarize([rec({ ts: now - 6 * HOUR - 20 * 60_000 }), rec({ ts: now - 50 * 60_000 })], now);
	assert.equal(s.window.requests, 1);
	assert.equal(s.window.msLeft, 3.5 * HOUR);
});

test("no active window once 5h have passed", () => {
	const s = summarize([rec({ ts: now - 6 * HOUR })], now);
	assert.equal(s.window, null);
});

test("TranscriptReader reads only appended lines and handles partial lines", async () => {
	const dir = await mkdtemp(join(tmpdir(), "claude-deck-"));
	await mkdir(join(dir, "proj"));
	const file = join(dir, "proj", "s.jsonl");
	await writeFile(file, line({ ts: now - HOUR, id: "a" }) + "\n" + '{"type":"user"}\n');
	const reader = new TranscriptReader(dir);
	assert.equal((await reader.read(now)).today.requests, 1);

	const next = line({ ts: now - 30 * 60_000, id: "b" });
	await appendFile(file, next.slice(0, 40));
	assert.equal((await reader.read(now)).today.requests, 1);
	await appendFile(file, next.slice(40) + "\n");
	assert.equal((await reader.read(now)).today.requests, 2);
});

test("formatters", () => {
	assert.equal(formatTokens(950), "950");
	assert.equal(formatTokens(87_441), "87k");
	assert.equal(formatTokens(4_200_000), "4.2M");
	assert.equal(formatDuration(3.5 * HOUR), "3h 30m");
	assert.equal(formatDuration(5 * 60_000), "5m");
});

test("renderers return SVG data URIs, including with no data", () => {
	const s = summarize([rec({ ts: now - HOUR, cwd: "C:\\a<b>" })], now);
	for (const r of [renderToday, renderWindow]) {
		for (const input of [s, null]) {
			const uri = r(input);
			assert.match(uri, /^data:image\/svg\+xml,/);
			const svg = decodeURIComponent(uri.split(",")[1]);
			assert.ok(!svg.includes("<b>"), "text is escaped");
		}
	}
});

test("summarize reports every session: where it started, its title, when it began and last wrote, and its context", () => {
	const s = summarize(
		[
			rec({ ts: now - 2 * HOUR, session: "a", cwd: "C:\\work\\alpha", cacheRead: 40_000 }),
			rec({ ts: now - HOUR, session: "b", cwd: "C:\\work\\beta", cacheRead: 9_990 }),
			rec({ ts: now - 30 * 60_000, session: "a", cwd: "C:\\work\\alpha\\sub", cacheRead: 60_000 }),
			rec({ ts: now - 10 * 60_000, session: "a", sidechain: true, cacheRead: 5_000 }),
		],
		now,
	);
	const byId = Object.fromEntries(s.sessions.map((x) => [x.sessionId, x]));
	assert.deepEqual(byId.a, {
		sessionId: "a",
		project: "alpha",
		title: "",
		startedAt: now - 2 * HOUR,
		lastWriteAt: now - 10 * 60_000,
		// Idle since its main conversation last got a reply; the subagent doesn't count.
		context: { used: 60_010, model: "claude-opus-5-5", idleMs: 30 * 60_000 },
	});
	assert.equal(byId.b.context.used, 10_000);
});

/** A transcript title line: a `custom-title` (set with /rename) or an `ai-title`. Neither has a timestamp. */
const titleLine = (kind, title, session = "s1") =>
	JSON.stringify(kind === "custom" ? { type: "custom-title", customTitle: title, sessionId: session } : { type: "ai-title", aiTitle: title, sessionId: session });

/** A reader over one transcript file holding `lines`. */
async function readerOver(lines) {
	const dir = await mkdtemp(join(tmpdir(), "claude-deck-"));
	await mkdir(join(dir, "proj"));
	const file = join(dir, "proj", "s.jsonl");
	await writeFile(file, lines.join("\n") + "\n");
	return { reader: new TranscriptReader(dir), file };
}

test("the session title is the latest custom title, even when an AI title came later", async () => {
	const { reader } = await readerOver([
		titleLine("ai", "Fix the parser"),
		titleLine("custom", "Old name"),
		line({ ts: now - HOUR, id: "a" }),
		titleLine("custom", "Approvals work"),
		titleLine("ai", "Something newer"),
	]);
	assert.equal((await reader.read(now)).context.title, "Approvals work");
});

test("every session carries its own session title, not only the latest one", async () => {
	const { reader } = await readerOver([
		titleLine("custom", "First session", "s1"),
		titleLine("ai", "Second session", "s2"),
		line({ ts: now - 2 * HOUR, id: "a", session: "s1" }),
		line({ ts: now - HOUR, id: "b", session: "s2" }),
	]);
	const { sessions } = await reader.read(now);
	assert.deepEqual(
		sessions.map((s) => [s.sessionId, s.title]),
		[
			["s1", "First session"],
			["s2", "Second session"],
		],
	);
});

test("with no custom title, the latest AI title is the session title", async () => {
	const { reader } = await readerOver([titleLine("ai", "First guess"), line({ ts: now - HOUR, id: "a" }), titleLine("ai", "Better guess")]);
	assert.equal((await reader.read(now)).context.title, "Better guess");
});

test("a session with no title lines has an empty title, and other sessions' titles don't leak in", async () => {
	const { reader } = await readerOver([titleLine("custom", "Someone else", "s2"), line({ ts: now - HOUR, id: "a" })]);
	const { context } = await reader.read(now);
	assert.equal(context.title, "");
	assert.equal(context.project, "demo");
});

test("a title outlives the pruning of old records and refreshes with nothing new", async () => {
	const { reader, file } = await readerOver([titleLine("custom", "Long-running"), line({ ts: now - 3 * 24 * HOUR, id: "old" })]);
	await reader.read(now);
	await appendFile(file, line({ ts: now - HOUR, id: "new" }) + "\n");
	assert.equal((await reader.read(now)).context.title, "Long-running");
	assert.equal((await reader.read(now)).context.title, "Long-running");
});

test("when a session's titles are in two files, the newer file's title wins, whatever order the files are listed in", async () => {
	const dir = await mkdtemp(join(tmpdir(), "claude-deck-"));
	await mkdir(join(dir, "proj"));
	// "a" sorts first but is written last, so it's the newer file.
	await writeFile(join(dir, "proj", "b.jsonl"), [titleLine("custom", "Older name"), line({ ts: now - 2 * HOUR, id: "x" })].join("\n") + "\n");
	await new Promise((r) => setTimeout(r, 20));
	await writeFile(join(dir, "proj", "a.jsonl"), [titleLine("custom", "Newer name"), line({ ts: now - HOUR, id: "y" })].join("\n") + "\n");
	assert.equal((await new TranscriptReader(dir).read(now)).context.title, "Newer name");
});
