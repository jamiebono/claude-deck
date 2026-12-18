// Renders the README's key images into docs/images from sample figures, using the
// plugin's own drawing code, so the pictures match what the keys draw.
import { mkdir, writeFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";
import { ContextKey } from "../src/context-key.js";
import { renderToday, renderWindow } from "../src/render.js";
import { UsageKey } from "../src/usage-key.js";
import { sessionHoldFace, sessionStatusFace } from "../src/session-status-key.js";
import { HealthKey } from "../src/health-key.js";
import { approveFace, denyFace, pendingFace } from "../src/approval-keys.js";
import { AttentionKey } from "../src/attention-key.js";
import { COLUMNS, ROWS, mainPositions } from "../src/profile.js";

// A Monday morning, local time, so the weekly reset reads as a weekday.
const now = new Date(2026, 11, 7, 10, 16, 0).getTime();
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Space between keys, and around them, in a strip. */
const GAP = 16;
/** Corner radius of a key, like the rounded keys on a Stream Deck. */
const RADIUS = 18;
const KEY = 144;

const contextFace = (used, settings, title = "Approvals from the deck keys") => {
	const key = new ContextKey();
	key.update({ context: { used, project: "claude-deck", title, model: "claude-opus-5-5", sessionId: "s", idleMs: 0 } });
	return key.face(settings);
};

const usageFace = (limit) => {
	const key = new UsageKey();
	const report = {
		fiveHour: { left: 84, resetsAt: now + 2 * HOUR + 14 * MINUTE },
		weekly: { left: 22, resetsAt: new Date(2026, 11, 10, 9, 0).getTime() },
		fable: { left: 7, resetsAt: new Date(2026, 11, 10, 9, 0).getTime() },
	};
	key.update({ report, readAt: now });
	return key.face({ limit }, now);
};

/** A Session Status key for one slot, from a sample SessionBoard slot view. */
const sessionFace = (status, { used = 64_000, since = 3 * MINUTE, seen = false, project = "claude-deck", title = "", blink = false, need = null } = {}) =>
	sessionStatusFace({ slot: 1, sessionId: "s", project, title, status, need, since: now - since, seen, context: { used, model: "m" } }, 1, now, { blink });

/** A Service Health key after one read of the status page, or before any. */
const healthFace = (indicator, description) => {
	const key = new HealthKey();
	if (indicator) key.update({ status: { indicator, description }, readAt: now });
	return key.face(now);
};

/** A Session Status slot for the Attention samples. */
const attentionSlot = (slot, overrides = {}) => ({
	slot,
	sessionId: `s${slot}`,
	project: "claude-deck",
	title: "Rate limit the API",
	status: "working",
	need: null,
	since: now - 5 * MINUTE,
	seen: false,
	context: { used: 64_000, model: "m" },
	...overrides,
});
/** A usage read with the 5-hour limit at `left`%, `passed` of the way through its window. */
const attentionUsage = (left, passed) => ({ report: { fiveHour: { left, resetsAt: now + (1 - passed) * 5 * HOUR } }, readAt: now });
/** An Attention key after one update with these sources. */
const attentionFace = (sources, settings = {}) => {
	const key = new AttentionKey();
	key.update({ slots: [], usage: null, health: null, ...sources }, now);
	return key.face(settings, now);
};

/** Sample held permission prompts, oldest first, and the slots their sessions hold. */
const held = [
	{ id: 1, sessionId: "s2", tool: "Bash", preview: "npm run pack && git push", arrivedAt: now, cwd: null, title: "Ship the release" },
	{ id: 2, sessionId: "s1", tool: "Write", preview: "src/index.js", arrivedAt: now, cwd: null, title: null },
	{ id: 3, sessionId: "s1", tool: "Edit", preview: "README.md", arrivedAt: now, cwd: null, title: null },
];
const slots = [{ slot: 1, sessionId: "s1", project: "api-server" }, { slot: 2, sessionId: "s2", project: "claude-deck" }];
const hookOn = { installed: true, listening: true, portFailure: null };

const strips = {
	keys: [
		renderToday({ today: { tokens: 4_820_000, requests: 86, output: 41_300 } }),
		contextFace(112_000),
		renderWindow({ window: { msLeft: 3 * HOUR + 42 * MINUTE, tokens: 1_930_000, requests: 128 } }),
		usageFace("fiveHour"),
	],
	"session-context": [
		contextFace(112_000),
		contextFace(131_000),
		contextFace(172_000),
		contextFace(131_000, { view: "contextWindow" }, "Refactor the usage reader"),
		contextFace(64_000, { titleSize: "large", titleLines: "1" }, "Fix the flaky test"),
		contextFace(64_000, {}, ""),
		// A key following Session Status slot 3 while that slot is empty.
		contextFace(64_000, { follow: "3" }),
	],
	"usage-left": [usageFace("fiveHour"), usageFace("weekly"), usageFace("fable")],
	"session-status": [
		sessionFace("working", { project: "api-server", title: "Rate limit the API", used: 41_000 }),
		sessionFace("needs-you", { project: "claude-deck", title: "Ship the release", need: "permission-prompt", blink: true, since: 2 * MINUTE }),
		sessionFace("needs-you", { project: "claude-deck", title: "Ship the release", need: "permission-prompt", since: 2 * MINUTE }),
		sessionFace("needs-you", { project: "web-app", title: "Pick a chart library", need: "question", used: 88_000, since: MINUTE }),
		sessionFace("done", { project: "docs-site", used: 128_000, since: 6 * MINUTE }),
		sessionStatusFace(undefined, 5, now),
		sessionHoldFace(6, 400, { undoing: false }),
	],
	approvals: [
		pendingFace(held, slots),
		approveFace({ pending: held[0], status: hookOn, remaining: 400 }),
		denyFace({ pending: held[0] }),
		pendingFace([], slots),
		approveFace({ pending: null, status: { installed: false, listening: true, portFailure: null }, remaining: null }),
	],
	"service-health": [
		healthFace("none", "All Systems Operational"),
		healthFace("minor", "Partially Degraded Service"),
		healthFace("major", "Partial System Outage"),
		healthFace(null),
	],
	attention: [
		attentionFace({ slots: [attentionSlot(1), attentionSlot(2, { status: "done" })], usage: attentionUsage(88, 0.4) }),
		attentionFace(
			{
				slots: [
					attentionSlot(1),
					attentionSlot(2, { status: "needs-you", need: "permission-prompt", title: "Ship the release", since: now - 3 * MINUTE }),
					attentionSlot(3, { title: "Big refactor", context: { used: 172_000, model: "m" } }),
				],
			},
			{ blink: true },
		),
		attentionFace({ slots: [attentionSlot(3, { title: "Big refactor", context: { used: 172_000, model: "m" } })] }),
		attentionFace({ slots: [attentionSlot(1)], usage: attentionUsage(8, 0.85) }),
		attentionFace({ slots: [attentionSlot(1)], usage: attentionUsage(88, 0.4), health: { reading: { status: { indicator: "major", description: "Partial System Outage" }, readAt: now }, failed: false } }),
	],
};

/**
 * A key the Stream Deck app draws itself (Text, Hotkey, folder): its title on
 * a plain key, as an SVG data URL like the plugin's faces.
 */
const titleFace = (title, { folder = false } = {}) => {
	const lines = title.split("\n");
	const top = 72 - (lines.length - 1) * 11;
	const text = lines
		.map((line, i) => `<text x="72" y="${top + i * 22}" font-family="Segoe UI, Arial, sans-serif" font-size="20" font-weight="600" fill="#FFFFFF" text-anchor="middle" dominant-baseline="central">${line}</text>`)
		.join("");
	const mark = folder ? `<path d="M48 98h18l6 6h24v16H48z" fill="#4A4A48"/>` : "";
	return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144"><rect width="144" height="144" fill="#2A2A28"/>${mark}${text}</svg>`)}`;
};

/** The default profile's main page (src/profile.js), drawn with sample figures. */
function profileRows() {
	const sample = {
		"session-status": [
			sessionFace("working", { project: "api-server", title: "Rate limit the API", used: 41_000 }),
			sessionFace("needs-you", { project: "claude-deck", title: "Ship the release", need: "permission-prompt", since: 2 * MINUTE }),
			sessionFace("done", { project: "docs-site", title: "Fix broken links", used: 128_000, since: 6 * MINUTE }),
			sessionFace("working", { project: "web-app", title: "Pick a chart library", used: 88_000 }),
			sessionFace("done", { project: "notes", seen: true, since: 40 * MINUTE }),
		],
	};
	const faces = {
		attention: attentionFace({ slots: [attentionSlot(2, { status: "needs-you", need: "permission-prompt", title: "Ship the release", since: now - 2 * MINUTE })] }),
		pending: pendingFace(held, slots),
		approve: approveFace({ pending: held[0], status: hookOn, remaining: null }),
		deny: denyFace({ pending: held[0] }),
	};
	const keys = mainPositions();
	return Array.from({ length: ROWS }, (_, y) =>
		Array.from({ length: COLUMNS }, (_, x) => {
			const key = keys[`${x},${y}`];
			if (key.kind !== "deck") return titleFace(key.title, { folder: key.kind === "folder" });
			return key.id === "session-status" ? sample[key.id][key.settings.slot - 1] : faces[key.id];
		}),
	);
}

/** Lays key faces (SVG data URLs) out in rows as one SVG; one row is a strip. */
function strip(faces) {
	const rows = Array.isArray(faces[0]) ? faces : [faces];
	const width = GAP + Math.max(...rows.map((r) => r.length)) * (KEY + GAP);
	const height = GAP + rows.length * (KEY + GAP);
	const keys = rows.flatMap((row, y) => row.map((face, x) => {
		const i = `${y}-${x}`;
		const svg = decodeURIComponent(face.slice(face.indexOf(",") + 1));
		return `<clipPath id="k${i}"><rect width="${KEY}" height="${KEY}" rx="${RADIUS}"/></clipPath>` +
			`<g transform="translate(${GAP + x * (KEY + GAP)} ${GAP + y * (KEY + GAP)})"><g clip-path="url(#k${i})">${svg}</g></g>`;
	}));
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">` +
		`<rect width="${width}" height="${height}" rx="${RADIUS + 6}" fill="#0E0E0D"/>${keys.join("")}</svg>`;
}

strips.profile = profileRows();

const dir = "docs/images";
await mkdir(dir, { recursive: true });
for (const [name, faces] of Object.entries(strips)) {
	const svg = strip(faces);
	const png = new Resvg(svg, { fitTo: { mode: "zoom", value: 2 } }).render().asPng();
	await writeFile(`${dir}/${name}.png`, png);
	console.log(`wrote ${dir}/${name}.png`);
}
