// The Session Context key: measures a session, the latest reply's or a Session
// Status slot's, against the smart zone (ADR 0001).
import { AMBER, DIM, GREEN, RED, card, clip, formatTokens, gauge, MAX_LABEL_LINES, wrapLines } from "./render.js";
import { MAX_SLOTS } from "./session-board.js";

/** Tokens a session can use before the model's reasoning starts to suffer. */
export const SMART_ZONE = 150_000;
/** Where the key turns amber, to warn before the edge of the smart zone. */
export const SMART_ZONE_WARNING = 120_000;
/**
 * The Title size setting: the title's text size in pixels, and how many
 * characters of it fit on one line at that size. Medium is the default.
 */
const TITLE_SIZES = {
	small: { px: 12, chars: 17 },
	medium: { px: 14, chars: 16 },
	large: { px: 16, chars: 14 },
};
/** Characters of a project name that fit on the key's one normal-size top line. */
const PROJECT_CHARS = 13;
/** The two context windows a session can have. */
const CONTEXT_WINDOW_200K = 200_000;
const CONTEXT_WINDOW_1M = 1_000_000;


/** Context window sizes are round numbers, so show 1M rather than 1.0M. */
const formatContextWindow = (n) => formatTokens(n).replace(/\.0(?=\D*$)/, "");

/** Tokens to or past the smart zone's edge, always in k: 0k, <1k, 38k. */
const formatDistance = (n) => (n === 0 ? "0k" : n < 1_000 ? "<1k" : formatTokens(n));

/** Headline and bar fill (0–1+) measured against the smart zone. */
function smartZoneView(c) {
	const headline =
		c.used >= SMART_ZONE ? `+${formatDistance(c.used - SMART_ZONE)}` : `${formatDistance(SMART_ZONE - c.used)} left`;
	return { headline, fill: c.used / SMART_ZONE };
}

/**
 * The context window to measure a session against. Transcripts rarely say, so
 * the key's setting decides (ADR 0003).
 */
function contextWindowSize(c, setting) {
	// Past 200k it can't be a 200k context window, whatever the setting says.
	if (c.used > CONTEXT_WINDOW_200K) return CONTEXT_WINDOW_1M;
	if (setting === "200k") return CONTEXT_WINDOW_200K;
	// Auto trusts the transcript, which marks a 1M session only now and then.
	if (setting === "auto") return c.model.includes("[1m]") ? CONTEXT_WINDOW_1M : CONTEXT_WINDOW_200K;
	return CONTEXT_WINDOW_1M;
}

/**
 * The Session Status slot a key's Follow setting names, or null when it
 * follows the latest reply (the default, and anything unrecognised).
 */
export function followedSlot(settings) {
	const slot = Number(settings?.follow);
	return Number.isInteger(slot) && slot >= 1 && slot <= MAX_SLOTS ? slot : null;
}

/** One session from a stats summary, in the shape the face draws. */
const snapshotOf = (s) => ({
	sessionId: s.sessionId,
	used: s.context.used,
	project: s.project,
	title: s.title,
	model: s.context.model,
	idleMs: s.context.idleMs,
});

/** Headline and bar fill (0–1) measured against the context window. */
function contextWindowView(c, size) {
	const percent = Math.min(100, Math.round((c.used / size) * 100));
	return { headline: `${percent}%`, fill: percent / 100 };
}

export class ContextKey {
	/** The latest reply's session. */
	#context = null;
	/**
	 * Each session's last real snapshot, by session ID: from the latest stats,
	 * or, for a session the latest read no longer has, the last one seen. It
	 * compares for the alert (ADR 0002) and draws a slot's long-idle session.
	 */
	#sessions = new Map();
	/** The session ID in each Session Status slot, by slot. */
	#slots = new Map();
	/**
	 * Records the latest stats summary. `alerts` lists the IDs of the sessions
	 * that left the smart zone in this update; each key showing one of them
	 * flashes (see shownSession).
	 */
	update(stats) {
		this.#context = stats?.context ?? null;
		// A session the reader has dropped last replied before its lookback, so it's long idle.
		for (const [id, c] of this.#sessions) this.#sessions.set(id, { ...c, idleMs: Infinity });
		const alerts = [];
		// Sessions without an ID never get here: there's no telling whether two are the same session.
		for (const s of stats?.sessions ?? []) {
			if (!s.context) continue;
			const prev = this.#sessions.get(s.sessionId);
			if (prev && prev.used < SMART_ZONE && s.context.used >= SMART_ZONE) alerts.push(s.sessionId);
			this.#sessions.set(s.sessionId, snapshotOf(s));
		}
		return { alerts };
	}

	/** The ID of the session a key with these settings shows, or null when it shows none. */
	shownSession(settings) {
		return this.#shown(settings)?.sessionId ?? null;
	}

	/**
	 * Takes the Session Status board's slots, `[{ slot, sessionId }]`, for the
	 * keys whose Follow setting names a slot.
	 */
	takeSlots(slots) {
		this.#slots = new Map(slots.map((s) => [s.slot, s.sessionId]));
	}

	/** The snapshot a key with these settings shows: its slot's session, or the latest reply's. */
	#shown(settings) {
		const slot = followedSlot(settings);
		if (slot === null) return this.#context;
		return this.#sessions.get(this.#slots.get(slot)) ?? null;
	}

	/**
	 * The key face as an SVG data URL, drawn with that key's settings. `follow`
	 * picks the session: a Session Status slot ("1" to "15"), or the latest
	 * reply's (the default). `view` is "contextWindow" or "smartZone" (the
	 * default); either way the colors follow the smart zone (ADR 0001).
	 */
	face(settings = {}) {
		const { view, contextWindow, titleSize, titleLines } = settings;
		const c = this.#shown(settings);
		if (!c) {
			const slot = followedSlot(settings);
			if (slot === null) return card("CONTEXT", "—", "no session", DIM);
			// A live session can hold a slot before it has a reply to measure.
			return card(`SLOT ${slot}`, "—", this.#slots.has(slot) ? "no reply yet" : "no session", DIM);
		}
		const color = c.used >= SMART_ZONE ? RED : c.used >= SMART_ZONE_WARNING ? AMBER : GREEN;
		const size = contextWindowSize(c, contextWindow);
		const { headline, fill } = view === "contextWindow" ? contextWindowView(c, size) : smartZoneView(c);
		const idle = c.idleMs > 10 * 60000 ? ` · idle` : "";
		const title = TITLE_SIZES[titleSize] ?? TITLE_SIZES.medium;
		return gauge({
			// The session title, so you can tell which session this is; else its project, as before.
			label: c.title ? wrapLines(c.title, title.chars, titleLines === "1" ? 1 : MAX_LABEL_LINES) : clip(c.project || "CONTEXT", PROJECT_CHARS),
			labelSize: title.px,
			headline,
			fill,
			barColor: color,
			detail: `${formatTokens(c.used)}/${formatContextWindow(size)}${idle}`,
		});
	}
}
