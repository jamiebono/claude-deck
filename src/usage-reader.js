// Gets usage left by running Claude Code in the background and asking it for
// its `/usage` report (ADR 0004).
import { parseUsageReport } from "./usage-report.js";

/** How often the figures are read while a Usage Left key is visible. */
export const READ_EVERY_MS = 5 * 60 * 1000;
/** The least time between two reads, however often a key is pressed. */
export const FORCED_READ_GAP_MS = 30 * 1000;

export class UsageReader {
	#launch;
	#now;
	/** When the latest read started, whether or not it worked. */
	#startedAt = null;
	/** The read that's running now, if one is. */
	#running = null;

	/** The latest good read: `{ report, readAt }`, or null before the first one. */
	latest = null;
	/**
	 * Why the most recent read failed, or null if it didn't: "notFound" (Claude
	 * Code isn't installed where the plugin looks), "failed" (it didn't run to
	 * the end) or "noLimits" (it ran but reported no usage limits).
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

	/** Reads, unless a read started within the last READ_EVERY_MS. */
	poll() {
		return this.#readUnlessWithin(READ_EVERY_MS);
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
			return;
		}
		const report = parseUsageReport(output);
		if (!report) {
			this.failure = "noLimits";
			return;
		}
		this.failure = null;
		this.latest = { report, readAt: this.#now() };
	}
}
