// The Approve key's hold: a press approves only after HOLD_TO_APPROVE_MS, so
// a brush against the key can't approve anything. Pure: presses, releases and
// the time go in; at most one approval comes out.

/** How long the Approve key must be held before it approves. */
export const HOLD_TO_APPROVE_MS = 1000;

export class ApproveHold {
	#allow;
	#isHeld;
	/** The current hold: `{ target, since }`, or null. */
	#hold = null;

	/**
	 * `allow(id)` approves one held permission prompt, returning false when
	 * it's gone; `isHeld(id)` says whether it's still held.
	 */
	constructor({ allow, isHeld }) {
		this.#allow = allow;
		this.#isHeld = isHeld;
	}

	/**
	 * Starts a hold aimed at `target`, the ID of the prompt the Pending key
	 * shows now. With nothing pending (null), there's nothing to hold for.
	 */
	press(target, now) {
		this.#hold = target === null ? null : { target, since: now };
	}

	/** Letting go before the hold completes cancels it. */
	release() {
		this.#hold = null;
	}

	/** How many milliseconds of the hold are left at `now`, or null when nothing is being held. */
	remaining(now) {
		return this.#hold ? Math.max(0, HOLD_TO_APPROVE_MS - (now - this.#hold.since)) : null;
	}

	/**
	 * Ends the hold as soon as its target is no longer held ("missed"): the
	 * approval never moves on to another prompt. Otherwise approves the target
	 * once the hold has lasted HOLD_TO_APPROVE_MS ("approved"). Null while
	 * the hold goes on, or with no hold.
	 */
	tick(now) {
		if (!this.#hold) return null;
		const { target, since } = this.#hold;
		if (!this.#isHeld(target)) {
			this.#hold = null;
			return "missed";
		}
		if (now - since < HOLD_TO_APPROVE_MS) return null;
		this.#hold = null;
		return this.#allow(target) ? "approved" : "missed";
	}
}
