// Gets usage left by running Claude Code in the background and asking it for
// its `/usage` report (ADR 0004).
import { parseUsageReport } from "./usage-report.js";

/** How often the figures are read while a Usage Left key is visible. */
export const READ_EVERY_MS = 5 * 60 * 1000;
/** The least time between two reads, however often a key is pressed. */
export const FORCED_READ_GAP_MS = 30 * 1000;
/**
 * How soon to read again after a report with no limits in it. Claude Code
 * returns one now and then, and hands the same answer to every read on this
 * machine for the next minute, so the retry waits just past that.
 */
export const RETRY_EMPTY_AFTER_MS = 65 * 1000;
/** How many of those early retries to make in a row before going back to READ_EVERY_MS. */
export const EMPTY_RETRIES = 3;

export class UsageReader {
	#launch;
	#now;
	/** When the latest read started, whether or not it worked. */
	#startedAt = null;
	/** The read that's running now, if one is. */
	#running = null;
	/** How many reads in a row have come back with no limits in them. */
	#emptyInARow = 0;

	/** The latest good read: `{ report, readAt }`, or null before the first one. */
	latest = null;
	/**
	 * Why the most recent read failed, or null if it didn't: "notFound" (Claude
	 * Code isn't installed where the plugin looks), "failed" (it didn't run to
	 * the end) or "noLimits" (it ran but its report had no usage limits in it).
	 */
	failure = null;

	/**
	 * `launch` starts Claude Code and resolves with what it printed; `now` is
	 * the clock. Both are passed in so tests don't start Claude Code or wait.
	 */
	constructor({ launch, now = Date.now }) {
		this.#launch = launch;
		this.#now = now;
	}

	/**
	 * Reads, unless a read started within the last READ_EVERY_MS. After a
	 * report with no limits in it, the wait is RETRY_EMPTY_AFTER_MS instead,
	 * for up to EMPTY_RETRIES reads in a row.
	 */
	poll() {
		const retrying = this.#emptyInARow > 0 && this.#emptyInARow <= EMPTY_RETRIES;
		return this.#readUnlessWithin(retrying ? RETRY_EMPTY_AFTER_MS : READ_EVERY_MS);
	}

	/** Reads now, for a key press, unless a read started within the last FORCED_READ_GAP_MS. */
	force() {
		return this.#readUnlessWithin(FORCED_READ_GAP_MS);
	}

	/** Never two reads at once: while one is running, every caller waits for that one. */
	#readUnlessWithin(gap) {
		if (this.#running) return this.#running;
		if (this.#startedAt !== null && this.#now() - this.#startedAt < gap) return Promise.resolve();
		this.#startedAt = this.#now();
		this.#running = this.#read().finally(() => (this.#running = null));
		return this.#running;
	}

	/** One read. A failed one leaves `latest` alone and records why in `failure`. */
	async #read() {
		let output;
		try {
			output = await this.#launch();
		} catch (err) {
			this.failure = err?.code === "ENOENT" ? "notFound" : "failed";
			this.#emptyInARow = 0;
			return;
		}
		const report = parseUsageReport(output);
		if (!report) {
			this.failure = "noLimits";
			this.#emptyInARow++;
			return;
		}
		this.failure = null;
		this.#emptyInARow = 0;
		this.latest = { report, readAt: this.#now() };
	}
}
