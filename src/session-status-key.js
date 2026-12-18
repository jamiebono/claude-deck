// The Session Status key: draws one slot of the SessionBoard snapshot.
import { AMBER, DIM, GREEN, PROJECT_CHARS, RED, card, clip, formatDuration, formatTokens, gauge, titleLabel } from "./render.js";
import { SMART_ZONE, SMART_ZONE_WARNING } from "./context-key.js";
import { formatCountdown } from "./key-hold.js";

const BLUE = "#539BF5";

/** Headline and its color for each session status. */
const HEADLINES = {
	working: ["working", BLUE],
	"needs-you": ["needs you", RED],
	done: ["done", GREEN],
};

/** The Needs you headline for each kind; a session with no known kind keeps "needs you". */
const NEED_HEADLINES = {
	"permission-prompt": "approve?",
	question: "question",
};

/** A session's bar color for `used` context tokens: green, amber from the warning, red past the smart zone; dim with no context. */
export const smartZoneColor = (used) => (used === null ? DIM : used >= SMART_ZONE ? RED : used >= SMART_ZONE_WARNING ? AMBER : GREEN);

/** The headline for a session status and its color: a Needs you session names its kind. */
export function statusHeadline(view) {
	const [plain, color] = HEADLINES[view.status];
	return [(view.status === "needs-you" && NEED_HEADLINES[view.need]) || plain, color];
}

/**
 * The face for `view`, one slot from SessionBoard's snapshot, or undefined
 * when slot number `slot` holds no session. A Needs you session not yet
 * pressed blinks: with `blink` set, this is its lit frame, solid red.
 * `titleSize` and `titleLines` are the key's Title settings, as on Session Context.
 */
export function sessionStatusFace(view, slot, now, { blink = false, titleSize, titleLines } = {}) {
	if (!view) return card(`SLOT ${slot}`, "—", "no session", DIM);
	const [headline, color] = statusHeadline(view);
	const used = view.context?.used ?? null;
	const barColor = smartZoneColor(used);
	// Once it stops, how long it has waited for you.
	const extra = view.status !== "working" ? formatDuration(now - view.since) : null;
	const lit = blink && view.status === "needs-you" && !view.seen;
	// The session title, so you can tell which session this is; else its project.
	const { label, labelSize } = view.title
		? titleLabel(view.title, { titleSize, titleLines })
		: { label: clip(view.project || `SLOT ${slot}`, PROJECT_CHARS), labelSize: undefined };
	return gauge({
		label,
		labelSize,
		headline,
		// Pressing dims Done; Needs you stays red, it just stops blinking.
		headlineColor: lit ? "#FFFFFF" : view.seen && view.status === "done" ? DIM : color,
		background: lit ? RED : undefined,
		textColor: lit ? "#FFFFFF" : null,
		fill: used === null ? 0 : used / SMART_ZONE,
		barColor,
		detail: [used === null ? null : formatTokens(used), extra].filter(Boolean).join(" · "),
	});
}

/**
 * A Session Status key being held: counting down `remaining` ms until it
 * hides its session, or, on an empty slot (`undoing`), brings the most
 * recently hidden one back.
 */
export function sessionHoldFace(slot, remaining, { undoing }) {
	return card(`SLOT ${slot}`, formatCountdown(remaining), undoing ? "hold to undo" : "hold to hide", AMBER);
}
