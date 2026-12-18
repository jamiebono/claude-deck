// Gets the service status from Anthropic's public status page, on a schedule
// (ADR 0008).
import { parseServiceStatus } from "./service-status.js";

/** How often the status page is read while a Service Health key is visible. */
export const HEALTH_READ_EVERY_MS = 5 * 60 * 1000;
/** The least time between two reads, however often a key is pressed. */
export const HEALTH_FORCED_READ_GAP_MS = 30 * 1000;

export class HealthReader {
	#fetchStatus;
	#now;
	/** When the latest read started, whether or not it worked. */
	#startedAt = null;
	/** The read that's running now, if one is. */
	#running = null;

	/** The latest good read: `{ status, readAt }`, or null before the first one. */
	latest = null;
	/**
	 * Why the most recent read failed, or null if it didn't: "unreachable"
	 * (the page didn't answer, or answered with an error) or "unreadable" (it
	 * answered with something that isn't a service status).
	 */
	failure = null;

	/**
	 * `fetchStatus` resolves with the status page's answer as text; `now` is
	 * the clock. Both are passed in so tests don't touch the network or wait.
	 */
	constructor({ fetchStatus, now = Date.now }) {
		this.#fetchStatus = fetchStatus;
		this.#now = now;
	}

	/** Reads, unless a read started within the last HEALTH_READ_EVERY_MS. */
	poll() {
		return this.#readUnlessWithin(HEALTH_READ_EVERY_MS);
	}

	/** Reads now, for a key press or a key appearing, unless one started within HEALTH_FORCED_READ_GAP_MS. */
	force() {
		return this.#readUnlessWithin(HEALTH_FORCED_READ_GAP_MS);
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
		let text;
		try {
			text = await this.#fetchStatus();
		} catch {
			this.failure = "unreachable";
			return;
		}
		const status = parseServiceStatus(text);
		if (!status) {
			this.failure = "unreadable";
			return;
		}
		this.failure = null;
		this.latest = { status, readAt: this.#now() };
	}
}
