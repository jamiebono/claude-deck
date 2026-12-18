// The Attention key: the one thing that most needs you right now, or a
// summary when nothing does (#41). Pure: the Session Status slots, the usage
// report and the status page reading go in; a key face comes out.
import { DIM, RED, PROJECT_CHARS, clip, formatDuration, formatTokens, gauge, titleLabel } from "./render.js";
import { LIMITS, LIMIT_LABELS, STALE_AFTER_MS, USAGE_LEFT_WARNING, colorFor, formatReset, pace } from "./usage-key.js";
import { HealthKey } from "./health-key.js";
import { SMART_ZONE } from "./context-key.js";
import { smartZoneColor, statusHeadline } from "./session-status-key.js";

/** The usage limit the summary shows. */
const SUMMARY_LIMIT = "fiveHour";
/** Characters of the summary's session counts that fit on one line at the usual label size. */
const SUMMARY_CHARS = 18;
/** Size of the summary's session counts when they take two lines, in pixels. */
const SUMMARY_TWO_LINE_PX = 14;

/**
 * Live sessions by status, for the summary's top line: "2 working · 1 done",
 * or two lines broken between statuses when that's too long for one.
 */
function sessionCounts(slots) {
	const count = (status) => slots.filter((s) => s.status === status).length;
	const parts = [
		[count("needs-you"), "need you"],
		[count("working"), "working"],
		[count("done"), "done"],
	].filter(([n]) => n > 0);
	if (!parts.length) return { label: "no sessions" };
	const counts = parts.map(([n, word]) => `${n} ${word}`);
	const line = counts.join(" · ");
	if (line.length <= SUMMARY_CHARS) return { label: line };
	return { label: [counts[0], counts.slice(1).join(" · ")], labelSize: SUMMARY_TWO_LINE_PX };
}

/**
 * How long after the key starts that nothing alerts. The first update often
 * comes before the session list or the usage report has been read (a usage
 * read can take up to 30 seconds), so what arrives then was already there.
 */
export const STARTUP_QUIET_MS = 30_000;
/** How urgent each kind of item is: lower is more urgent. */
const URGENCY = { "needs-you": 0, "smart-zone": 1, usage: 2, incident: 3 };

/** A usage limit's figure on a gauge, with its pace tick, as on Usage Left. */
function usageGauge({ label, labelSize, figure, passed, detail, badge = null }) {
	return gauge({
		label,
		labelSize,
		headline: `${figure.left}%`,
		fill: figure.left / 100,
		barColor: colorFor(figure.left),
		detail,
		tick: passed === null ? null : 1 - passed,
		badge,
	});
}

/** Forgets the IDs in `memory` (ID → keep until) that are gone from `present` and past their keep-until time. */
function forget(memory, present, now) {
	for (const [id, keepUntil] of memory) if (!present.has(id) && keepUntil <= now) memory.delete(id);
}

/** A session's name for the top of the key: its title, laid out by the key's Title settings, else its project. */
function sessionLabel(s, settings) {
	if (s.title) return titleLabel(s.title, settings);
	return { label: clip(s.project || `SLOT ${s.slot}`, PROJECT_CHARS), labelSize: undefined };
}

export class AttentionKey {
	#slots = [];
	#usage = null;
	/** The status page reading, kept by the Service Health key's own rules. */
	#health = new HealthKey();
	/**
	 * Items you pressed past, by ID, with when they may be forgotten. An item
	 * stays seen until it goes away: a session drops back under the smart zone
	 * or stops needing you, an incident ends. A usage limit stays seen until its
	 * usage window resets, however often it goes on and off pace in between.
	 */
	#seen = new Map();
	/** Every item the key has known about, kept the same way, so only a new one alerts. */
	#known = new Map();
	/** When the key started, for STARTUP_QUIET_MS. */
	#startedAt = null;
	/** How urgent the most urgent item was at the last update; Infinity when nothing was. */
	#topUrgency = Infinity;

	/**
	 * Takes the latest of every source: `slots` (the Session Status board's
	 * snapshot), `usage` (the usage reader's latest good read, or null) and
	 * `health` (`{ reading, failed }` from the status page reader). `alert` is
	 * true when the most urgent item is one the key hasn't known before, and
	 * at least as urgent as what was on top; never within STARTUP_QUIET_MS.
	 */
	update({ slots = [], usage = null, health = null }, now) {
		this.#slots = slots;
		this.#usage = usage;
		this.#health.update(health?.reading ?? null, { failed: health?.failed ?? false });
		const all = this.#allItems(now);
		const present = new Set(all.map((i) => i.id));
		forget(this.#seen, present, now);
		forget(this.#known, present, now);
		this.#startedAt ??= now;
		const [top] = this.#items(now);
		const urgency = top ? URGENCY[top.kind] : Infinity;
		const quiet = now - this.#startedAt < STARTUP_QUIET_MS;
		const alert = !quiet && top !== undefined && !this.#known.has(top.id) && urgency <= this.#topUrgency;
		for (const item of all) this.#known.set(item.id, item.keepUntil);
		this.#topUrgency = urgency;
		return { alert };
	}

	/**
	 * A press on the key. On a session that needs you, `acknowledge` names its
	 * slot, for the board to mark it seen as a press on its Session Status
	 * key would; any other item is seen from now on. Null when nothing needs you.
	 */
	press(now) {
		const [top] = this.#items(now);
		if (!top) return null;
		if (top.kind === "needs-you") return { acknowledge: top.session.slot };
		this.#seen.set(top.id, top.keepUntil);
		return { acknowledge: null };
	}

	/**
	 * Usage limits that need you as of `now`, in Usage Left's order: usage
	 * left in the amber band or below ("low"), or ahead of pace ("ahead"). A
	 * stale read, or a figure whose usage window has ended, doesn't count.
	 */
	#usageItems(now) {
		const items = [];
		for (const limit of LIMITS) {
			const figure = this.#figure(limit, now);
			if (!figure) continue;
			const passed = pace(limit, figure.resetsAt, now);
			// Ahead of pace (GLOSSARY.md): less left than the share of the window still to come.
			const ahead = passed !== null && figure.left < (1 - passed) * 100;
			if (figure.left <= USAGE_LEFT_WARNING || ahead) {
				const why = figure.left <= USAGE_LEFT_WARNING ? "low" : "ahead";
				// Usage left only falls within a usage window, so the item is kept until the window resets.
				items.push({ id: `usage:${limit}:${figure.resetsAt}:${why}`, kind: "usage", keepUntil: figure.resetsAt ?? 0, limit, figure, passed, why });
			}
		}
		return items;
	}

	/** A usage limit's figure as of `now`, or null when the read is stale or its usage window has ended. */
	#figure(limit, now) {
		if (!this.#usage || now - this.#usage.readAt > STALE_AFTER_MS) return null;
		const figure = this.#usage.report[limit];
		if (!figure || (figure.resetsAt !== null && now >= figure.resetsAt)) return null;
		return figure;
	}

	/** What needs you, most urgent first, leaving out what you've pressed past. */
	#items(now) {
		return this.#allItems(now).filter((i) => !this.#seen.has(i.id));
	}

	/**
	 * Everything that needs you, most urgent first: sessions that need you
	 * (oldest first), live sessions past the smart zone, usage limits running
	 * low or ahead of pace, then an incident.
	 */
	#allItems(now) {
		const needsYou = this.#slots
			.filter((s) => s.status === "needs-you" && !s.seen)
			.sort((a, b) => a.since - b.since)
			.map((s) => ({ id: `needs-you:${s.sessionId}:${s.since}`, kind: "needs-you", keepUntil: 0, session: s }));
		const pastZone = this.#slots
			.filter((s) => (s.context?.used ?? 0) >= SMART_ZONE)
			.map((s) => ({ id: `smart-zone:${s.sessionId}`, kind: "smart-zone", keepUntil: 0, session: s }));
		const incident = this.#health.incident(now);
		const incidents = incident ? [{ id: `incident:${incident.indicator}:${incident.description}`, kind: "incident", keepUntil: 0 }] : [];
		return [...needsYou, ...pastZone, ...this.#usageItems(now), ...incidents];
	}

	/**
	 * The key face as of `now`, as an SVG data URL. `blink` is the lit frame
	 * of a blinking Needs you; `titleSize` and `titleLines` shape a session title.
	 */
	face({ blink = false, titleSize, titleLines } = {}, now = Date.now()) {
		const [top, ...rest] = this.#items(now);
		if (!top) return this.#summary(now);
		const badge = rest.length > 0 ? `+${rest.length}` : null;
		if (top.kind === "usage") {
			const { limit, figure, passed, why } = top;
			const detail = [why, formatReset(figure.resetsAt, now)].filter(Boolean).join(" · ");
			return usageGauge({ label: LIMIT_LABELS[limit], figure, passed, detail, badge });
		}
		if (top.kind === "incident") return this.#health.face(now);
		const s = top.session;
		const { label, labelSize } = sessionLabel(s, { titleSize, titleLines });
		const used = s.context?.used ?? null;
		if (top.kind === "needs-you") {
			const [headline, color] = statusHeadline(s);
			return gauge({
				label,
				labelSize,
				headline,
				headlineColor: blink ? "#FFFFFF" : color,
				background: blink ? RED : undefined,
				textColor: blink ? "#FFFFFF" : null,
				fill: used === null ? 0 : used / SMART_ZONE,
				barColor: smartZoneColor(used),
				detail: `${s.slot} · ${formatDuration(now - s.since)}`,
				badge,
			});
		}
		return gauge({
			label,
			labelSize,
			headline: `+${formatTokens(used - SMART_ZONE)}`,
			fill: 1,
			barColor: RED,
			detail: `${s.slot} · past zone`,
			badge,
		});
	}

	/** Nothing needs you: live sessions, and the 5-hour limit's usage left and reset. */
	#summary(now) {
		const { label, labelSize } = sessionCounts(this.#slots);
		const figure = this.#figure(SUMMARY_LIMIT, now);
		if (!figure) return gauge({ label, labelSize, headline: "OK", fill: 0, barColor: DIM, detail: "nothing needs you" });
		const passed = pace(SUMMARY_LIMIT, figure.resetsAt, now);
		return usageGauge({ label, labelSize, figure, passed, detail: formatReset(figure.resetsAt, now) });
	}
}
