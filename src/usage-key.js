// The Usage Left key: how much of one usage limit is left, and when its usage
// window resets.
import { AMBER, DIM, GREEN, RED, card, formatDuration, gauge } from "./render.js";

/** The label each usage limit puts on a key's face. */
export const LIMIT_LABELS = { fiveHour: "5H LEFT", weekly: "WEEK LEFT", fable: "FABLE LEFT" };
/** The usage limits a key can show, as its `limit` setting names them. */
export const LIMITS = Object.keys(LIMIT_LABELS);
/** The limit a key shows until its setting says otherwise. */
const DEFAULT_LIMIT = "fiveHour";
/** Usage left, in percent, at or below which the key turns amber. */
export const USAGE_LEFT_WARNING = 25;
/** Usage left, in percent, at or below which the key turns red and alerts. */
export const USAGE_LEFT_LOW = 10;
/** How old the latest good read can get before the key greys out. */
export const STALE_AFTER_MS = 15 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
/** How long each usage limit's usage window lasts. */
export const USAGE_WINDOW_MS = { fiveHour: 5 * HOUR_MS, weekly: 7 * 24 * HOUR_MS, fable: 7 * 24 * HOUR_MS };
/** A reset closer than this many minutes shows as a countdown; further away, as a weekday and time. */
const COUNTDOWN_WITHIN_MINUTES = 24 * 60;

const MINUTE_MS = 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const twoDigits = (n) => String(n).padStart(2, "0");

/** The usage limit a key with these settings shows. */
export const shownLimit = ({ limit } = {}) => (LIMITS.includes(limit) ? limit : DEFAULT_LIMIT);

/**
 * Pace (GLOSSARY.md): the share of a usage limit's usage window that has
 * passed at `now`, from 0 to 1, worked out back from when the window resets.
 * Null when the report gives no reset time.
 */
export function pace(limit, resetsAt, now) {
	if (resetsAt === null) return null;
	const length = USAGE_WINDOW_MS[limit];
	return Math.min(Math.max((length - (resetsAt - now)) / length, 0), 1);
}

/** The bar color for `left` percent of a usage limit: green, amber at USAGE_LEFT_WARNING, red at USAGE_LEFT_LOW. */
export const colorFor = (left) => (left <= USAGE_LEFT_LOW ? RED : left <= USAGE_LEFT_WARNING ? AMBER : GREEN);

/** When a usage window resets, as the key's bottom line. */
export function formatReset(resetsAt, now) {
	if (resetsAt === null) return "";
	// Measured in whole minutes, as the countdown shows them, so it never reads 24h 00m.
	if (Math.round((resetsAt - now) / MINUTE_MS) < COUNTDOWN_WITHIN_MINUTES) return formatDuration(resetsAt - now);
	const d = new Date(resetsAt);
	return `${WEEKDAYS[d.getDay()]} ${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`;
}

export class UsageKey {
	/** The latest good read: `{ report, readAt }`, or null before the first one. */
	#reading = null;

	/** The last real figure seen for each limit, so a gap can't hide a crossing (ADR 0002). */
	#lastSeen = {};

	/**
	 * Records the latest good read; a null, from before the first one, changes
	 * nothing. `alerts` names each limit that this read shows crossing to
	 * USAGE_LEFT_LOW or below within one usage window.
	 */
	update(reading) {
		const alerts = [];
		if (!reading) return { alerts };
		this.#reading = reading;
		for (const limit of LIMITS) {
			const next = reading.report[limit];
			if (!next) continue;
			const prev = this.#lastSeen[limit];
			this.#lastSeen[limit] = next;
			const crossed =
				prev !== undefined &&
				// Without a reset time there's no telling whether it's the same usage window.
				next.resetsAt !== null &&
				prev.resetsAt === next.resetsAt &&
				prev.left > USAGE_LEFT_LOW &&
				next.left <= USAGE_LEFT_LOW;
			if (crossed) alerts.push(limit);
		}
		return { alerts };
	}

	/**
	 * The key face as of `now` as an SVG data URL, for a key whose `limit`
	 * setting is "fiveHour" (the default), "weekly" or "fable".
	 */
	face(settings, now = Date.now()) {
		const limit = shownLimit(settings);
		const label = LIMIT_LABELS[limit];
		const blank = (why) => card(label, "—", why, DIM);
		if (!this.#reading) return blank("no data");
		const figure = this.#reading.report[limit];
		// Only the Fable limit is one an account can simply not have.
		if (!figure) return blank(limit === "fable" ? "no Fable limit" : "no data");
		// Its usage window has ended, so the figure is known to be wrong.
		if (figure.resetsAt !== null && now >= figure.resetsAt) return blank("no data");
		const age = now - this.#reading.readAt;
		const stale = age > STALE_AFTER_MS;
		// The bar drains, so on pace means usage left reaches past the tick at
		// the share of the window still to come. A stale figure gets no tick:
		// the bar no longer says where usage is.
		const passed = stale ? null : pace(limit, figure.resetsAt, now);
		return gauge({
			label,
			headline: `${figure.left}%`,
			headlineColor: stale ? DIM : undefined,
			fill: figure.left / 100,
			barColor: stale ? DIM : colorFor(figure.left),
			detail: stale ? `stale · ${formatDuration(age)}` : formatReset(figure.resetsAt, now),
			tick: passed === null ? null : 1 - passed,
		});
	}
}
