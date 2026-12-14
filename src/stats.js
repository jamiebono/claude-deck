// Reads Claude Code's local transcripts (~/.claude/projects/**/*.jsonl) and
// summarises them into the three numbers the keys show.
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join, basename } from "node:path";

export const WINDOW_MS = 5 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Default location of Claude Code transcripts; CLAUDE_CONFIG_DIR overrides ~/.claude. */
export function defaultProjectsDir() {
	const base = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
	return join(base, "projects");
}

/**
 * Turns one transcript line into a usage record, or null if it isn't an
 * assistant message with token usage.
 */
export function parseLine(line) {
	if (!line || !line.includes('"usage"')) return null;
	let o;
	try {
		o = JSON.parse(line);
	} catch {
		return null;
	}
	const u = o?.message?.usage;
	if (o.type !== "assistant" || !u || !o.timestamp) return null;
	const ts = Date.parse(o.timestamp);
	if (Number.isNaN(ts)) return null;
	return {
		// Claude Code writes the same API response more than once while streaming.
		key: `${o.message.id ?? ""}:${o.requestId ?? ""}`,
		ts,
		sessionId: o.sessionId ?? "",
		cwd: o.cwd ?? "",
		model: o.message.model ?? "",
		sidechain: Boolean(o.isSidechain),
		input: u.input_tokens ?? 0,
		output: u.output_tokens ?? 0,
		cacheCreate: u.cache_creation_input_tokens ?? 0,
		cacheRead: u.cache_read_input_tokens ?? 0,
	};
}

export const totalTokens = (r) => r.input + r.output + r.cacheCreate + r.cacheRead;
const contextTokens = (r) => r.input + r.cacheCreate + r.cacheRead;

function startOfLocalDay(now) {
	const d = new Date(now);
	d.setHours(0, 0, 0, 0);
	return d.getTime();
}

/**
 * Finds the current 5-hour window the way ccusage does: a window starts at the
 * hour of its first message and a new one begins once 5 hours have passed
 * since that start, or after a 5-hour gap. This is an estimate; Anthropic's
 * own limit accounting isn't exposed locally.
 */
function currentWindow(sorted, now) {
	let start = null;
	let last = null;
	let tokens = 0;
	let requests = 0;
	for (const r of sorted) {
		if (start === null || r.ts - start >= WINDOW_MS || r.ts - last >= WINDOW_MS) {
			start = Math.floor(r.ts / HOUR_MS) * HOUR_MS;
			tokens = 0;
			requests = 0;
		}
		last = r.ts;
		tokens += totalTokens(r);
		requests++;
	}
	if (start === null || now - start >= WINDOW_MS) return null;
	return { start, end: start + WINDOW_MS, msLeft: start + WINDOW_MS - now, tokens, requests };
}

/** Pure summary of usage records as of `now` (ms since epoch). */
export function summarize(records, now = Date.now()) {
	const seen = new Set();
	const unique = [];
	for (const r of records) {
		if (seen.has(r.key)) continue;
		seen.add(r.key);
		unique.push(r);
	}
	unique.sort((a, b) => a.ts - b.ts);

	const dayStart = startOfLocalDay(now);
	const today = { tokens: 0, output: 0, requests: 0 };
	for (const r of unique) {
		if (r.ts < dayStart) continue;
		today.tokens += totalTokens(r);
		today.output += r.output;
		today.requests++;
	}

	// The main conversation of whichever session spoke last.
	let latest = null;
	for (const r of unique) if (!r.sidechain) latest = r;
	let context = null;
	if (latest) {
		// Name the project after where the session started; its cwd can drift later.
		const first = unique.find((r) => r.sessionId === latest.sessionId && r.cwd) ?? latest;
		// The context window isn't here: transcripts rarely record it, so each key
		// decides from its own setting (ADR 0003).
		context = {
			sessionId: latest.sessionId,
			used: contextTokens(latest),
			project: first.cwd ? basename(first.cwd) : "",
			model: latest.model,
			idleMs: now - latest.ts,
		};
	}

	return { today, context, sessions: sessionsOf(unique), window: currentWindow(unique, now) };
}

/**
 * Every session in the records, oldest first: its project (named after where
 * it started), when it began and last wrote, and its main conversation's
 * latest context. Subagents' writes count as activity but not as context.
 */
function sessionsOf(sorted) {
	const byId = new Map();
	for (const r of sorted) {
		if (!r.sessionId) continue;
		let s = byId.get(r.sessionId);
		if (!s) {
			s = { sessionId: r.sessionId, project: "", startedAt: r.ts, lastWriteAt: r.ts, context: null };
			byId.set(r.sessionId, s);
		}
		if (!s.project && r.cwd) s.project = basename(r.cwd);
		s.lastWriteAt = r.ts;
		if (!r.sidechain) s.context = { used: contextTokens(r), model: r.model };
	}
	return [...byId.values()];
}

/**
 * Keeps per-file read offsets so each refresh only parses lines appended since
 * the last one, and skips files untouched within the lookback period.
 */
export class TranscriptReader {
	constructor(dir = defaultProjectsDir()) {
		this.dir = dir;
		this.files = new Map(); // path -> { offset, rest, records }
	}

	async read(now = Date.now()) {
		// Enough history for "today" and to place the start of the current 5h window.
		const cutoff = Math.min(startOfLocalDay(now), now - 2 * WINDOW_MS);
		const paths = await listJsonl(this.dir);
		const live = new Set();
		for (const path of paths) {
			let st;
			try {
				st = await stat(path);
			} catch {
				continue;
			}
			if (st.mtimeMs < cutoff) continue;
			live.add(path);
			let f = this.files.get(path);
			if (!f || st.size < f.offset) {
				f = { offset: 0, rest: "", records: [] };
				this.files.set(path, f);
			}
			if (st.size > f.offset) await readNew(path, f, st.size);
			f.records = f.records.filter((r) => r.ts >= cutoff);
		}
		for (const path of this.files.keys()) if (!live.has(path)) this.files.delete(path);
		return summarize([...this.files.values()].flatMap((f) => f.records), now);
	}
}

async function listJsonl(dir) {
	try {
		const entries = await readdir(dir, { recursive: true, withFileTypes: true });
		return entries
			.filter((e) => e.isFile() && e.name.endsWith(".jsonl"))
			.map((e) => join(e.parentPath ?? e.path, e.name));
	} catch {
		return [];
	}
}

function readNew(path, f, size) {
	return new Promise((resolve) => {
		const stream = createReadStream(path, { start: f.offset, end: size - 1, encoding: "utf8" });
		stream.on("data", (chunk) => {
			const lines = (f.rest + chunk).split("\n");
			f.rest = lines.pop();
			for (const line of lines) {
				const r = parseLine(line);
				if (r) f.records.push(r);
			}
		});
		stream.on("end", () => {
			f.offset = size;
			resolve();
		});
		stream.on("error", () => resolve());
	});
}
