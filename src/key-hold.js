// A key's long press: it acts only after HOLD_MS, so a brush against the key
// can't do anything. The Approve key approves with it; a Session Status key
// hides its session, or on an empty slot brings one back; Ask Matt asks "what
// next?". Pure: presses, releases and the time go in; at most
// one action comes out.

/** How long a key must be held before its long press acts. */
export const HOLD_MS = 1000;

/** The seconds left in a hold, in tenths, rounded up, as a key face shows them: `0.7`. */
export const formatCountdown = (ms) => (Math.ceil(ms / 100) / 10).toFixed(1);

export class KeyHold {
	#act;
	#isValid;
	/** The current hold: `{ target, since }`, or null. */
	#hold = null;

	/**
	 * `act(target)` does the long press's work, returning false when it
	 * couldn't; `isValid(target)` says whether the target is still there to act on.
	 */
	constructor({ act, isValid }) {
		this.#act = act;
		this.#isValid = isValid;
	}

	/**
	 * Starts a hold aimed at `target`, captured now so the hold can't move on
	 * to something else. With no target (null), there's nothing to hold for.
	 */
	press(target, now) {
		this.#hold = target === null ? null : { target, since: now };
	}

	/**
	 * Letting go before the hold completes cancels it. True when that made
	 * it a short press: a hold was still going.
	 */
	release() {
		const short = this.#hold !== null;
		this.#hold = null;
		return short;
	}

	/** How many milliseconds of the hold are left at `now`, or null when nothing is being held. */
	remaining(now) {
		return this.#hold ? Math.max(0, HOLD_MS - (now - this.#hold.since)) : null;
	}

	/**
	 * Ends the hold as soon as its target is gone ("missed"): the long press
	 * never moves on to another target. Otherwise acts on the target once the
	 * hold has lasted HOLD_MS ("done"). Null while the hold goes on, or with no hold.
	 */
	tick(now) {
		if (!this.#hold) return null;
		const { target, since } = this.#hold;
		if (!this.#isValid(target)) {
			this.#hold = null;
			return "missed";
		}
		if (now - since < HOLD_MS) return null;
		this.#hold = null;
		return this.#act(target) ? "done" : "missed";
	}
}
