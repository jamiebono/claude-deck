// The Service Health key: whether Anthropic's status page reports an incident
// on Claude (ADR 0008).
import { AMBER, DIM, GREEN, RED, card, clip } from "./render.js";

const LABEL = "SERVICE";
/** How old the latest good read can get, once a read has failed, before the key stops showing it. */
export const STATUS_STALE_AFTER_MS = 15 * 60 * 1000;
/** The indicator the status page gives when it reports no incident. */
const NO_INCIDENT = "none";
/** The colour of each indicator the status page documents. Any other is amber. */
const INDICATOR_COLORS = { none: GREEN, minor: AMBER, major: RED, critical: RED };
/** The most characters of the indicator that fit as the headline ("critical" just does). */
const HEADLINE_CHARS = 8;
/** The most characters of the description that fit on the bottom line. */
const DETAIL_CHARS = 16;

export class HealthKey {
	/** The latest good read: `{ status, readAt }`, or null before the first one. */
	#reading = null;
	/** Whether the most recent read failed. */
	#failed = false;

	/**
	 * Records the latest good read, and whether the most recent read `failed`.
	 * A null reading, from before the first good one, leaves the last one
	 * alone. `alert` is true when this read is the first to show an incident
	 * after one that showed none. It compares with the last real read, so a
	 * failed read in between can't hide the change (as in ADR 0002).
	 */
	update(reading, { failed = false } = {}) {
		this.#failed = failed;
		if (!reading) return { alert: false };
		const prev = this.#reading?.status.indicator;
		this.#reading = reading;
		return { alert: prev === NO_INCIDENT && reading.status.indicator !== NO_INCIDENT };
	}

	/**
	 * The status to trust as of `now`, or null. An old status still counts
	 * until a read fails, so a key coming back into view doesn't blank while
	 * its first read is on the way.
	 */
	#trusted(now) {
		const stale = this.#failed && this.#reading && now - this.#reading.readAt > STATUS_STALE_AFTER_MS;
		return !this.#reading || stale ? null : this.#reading.status;
	}

	/** The incident the status page reports as of `now`, `{ indicator, description }`, or null when there's none to trust. */
	incident(now = Date.now()) {
		const status = this.#trusted(now);
		return status && status.indicator !== NO_INCIDENT ? status : null;
	}

	/** The key face as of `now`, as an SVG data URL. */
	face(now = Date.now()) {
		const status = this.#trusted(now);
		if (!status) return card(LABEL, "—", "no data", DIM);
		const { indicator, description } = status;
		if (indicator === NO_INCIDENT) return card(LABEL, "OK", "operational", GREEN);
		return card(LABEL, clip(indicator, HEADLINE_CHARS), clip(description, DETAIL_CHARS), INDICATOR_COLORS[indicator] ?? AMBER);
	}
}
