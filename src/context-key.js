// The Session Context key: measures the session against the smart zone (ADR 0001).
import { AMBER, DIM, GREEN, RED, card, clip, formatTokens, gauge, MAX_LABEL_LINES, wrapLines } from "./render.js";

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

/** Headline and bar fill (0–1) measured against the context window. */
function contextWindowView(c, size) {
	const percent = Math.min(100, Math.round((c.used / size) * 100));
	return { headline: `${percent}%`, fill: percent / 100 };
}

export class ContextKey {
	#context = null;
	/** The last real snapshot, so a refresh with no context can't hide a crossing. */
	#lastSeen = null;

	/**
	 * Records the latest context snapshot from a stats summary. `alert` is true
	 * when this update is the one where the session left the smart zone.
	 */
	update(stats) {
		const next = stats?.context ?? null;
		this.#context = next;
		if (!next) return { alert: false };
		const prev = this.#lastSeen;
		this.#lastSeen = next;
		const crossed =
			prev !== null &&
			// Without an ID there's no telling whether it's the same session.
			next.sessionId !== "" &&
			prev.sessionId === next.sessionId &&
			prev.used < SMART_ZONE &&
			next.used >= SMART_ZONE;
		return { alert: crossed };
	}

	/**
	 * The key face for the latest snapshot as an SVG data URL, drawn with that
	 * key's settings. `view` is "contextWindow" or "smartZone" (the default);
	 * either way the colors follow the smart zone (ADR 0001).
	 */
	face({ view, contextWindow, titleSize, titleLines } = {}) {
		const c = this.#context;
		if (!c) return card("CONTEXT", "—", "no session", DIM);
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
