// The Usage Left key: how much of one usage limit is left, and when its usage
// window resets.
import { AMBER, DIM, GREEN, RED, card, formatDuration, gauge } from "./render.js";

/** The usage limits a key can show, with the label each puts on its face. */
const LABELS = { fiveHour: "5H LEFT", weekly: "WEEK LEFT", fable: "FABLE LEFT" };
/** The limit a key shows until its setting says otherwise. */
const DEFAULT_LIMIT = "fiveHour";
/** Usage left, in percent, at or below which the key turns amber. */
export const USAGE_LEFT_WARNING = 25;
/** Usage left, in percent, at or below which the key turns red and alerts. */
export const USAGE_LEFT_LOW = 10;
/** How old the latest good read can get before the key greys out. */
export const STALE_AFTER_MS = 15 * 60 * 1000;

/** The usage limit a key with these settings shows. */
export const shownLimit = ({ limit } = {}) => (Object.hasOwn(LABELS, limit) ? limit : DEFAULT_LIMIT);

const colorFor =(left) => (left <= USAGE_LEFT_LOW ? RED : left <= USAGE_LEFT_WARNING ? AMBER : GREEN);

/** A reset closer than this shows as a countdown; further away, as a weekday and time. */
const COUNTDOWN_WITHIN_MS = 24 * 60 * 60 * 1000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const twoDigits = (n) => String(n).padStart(2, "0");

/** When a usage window resets, as the key's bottom line. */
function formatReset(resetsAt, now) {
	if (resetsAt === null || resetsAt <= now) return "";
	if (resetsAt - now < COUNTDOWN_WITHIN_MS) return formatDuration(resetsAt - now);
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
		for (const limit of Object.keys(LABELS)) {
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
		const shown = shownLimit(settings);
		const blank = (why) => card(LABELS[shown], "—", why, DIM);
		if (!this.#reading) return blank("no data");
		const figure = this.#reading.report[shown];
		// Only the Fable limit is one an account can simply not have.
		if (!figure) return blank(shown === "fable" ? "no Fable limit" : "no data");
		const { readAt } = this.#reading;
		// The usage window ended after this figure was read, so the figure is known to be wrong.
		if (figure.resetsAt !== null && readAt < figure.resetsAt && now >= figure.resetsAt) return blank("no data");
		const age = now - readAt;
		const stale = age > STALE_AFTER_MS;
		return gauge({
			label: LABELS[shown],
			headline: `${figure.left}%`,
			headlineColor: stale ? DIM : undefined,
			fill: figure.left / 100,
			barColor: stale ? DIM : colorFor(figure.left),
			detail: stale ? `stale · ${formatDuration(age)}` : formatReset(figure.resetsAt, now),
		});
	}
}
