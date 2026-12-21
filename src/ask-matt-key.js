// The Ask Matt key (ADR 0012): a tap types the /ask-matt skill and stops, so
// you can add your question, like the profile's other skill keys; a long press
// asks "what next?" and sends it. Pure: what each press types, and the face.
import { DIM, ORANGE, key, text } from "./render.js";
import { formatCountdown } from "./key-hold.js";

/** The skill's command, with the space a skill key leaves for your input. */
export const ASK_MATT = "/mattpocock-skills:ask-matt ";
/** What a long press asks. */
export const WHAT_NEXT = "what next?";

/** What a tap types: the command, without Enter. */
export const tapTyping = { text: ASK_MATT, enter: false };
/** What a long press types: the command and "what next?", then Enter. */
export const holdTyping = { text: `${ASK_MATT}${WHAT_NEXT}`, enter: true };

/**
 * The key's face, drawn like the profile's skill keys: `SKILL`, its name, and
 * what a hold does. `remaining` is the milliseconds left in a hold being
 * shown, or null; then the face counts down instead.
 */
export function askMattFace({ remaining = null } = {}) {
	if (remaining !== null) {
		return key(text(72, 30, 17, ORANGE, "SKILL", 700) + text(72, 86, 44, "#FFFFFF", formatCountdown(remaining), 700) + text(72, 122, 16, DIM, "keep holding"));
	}
	return key(
		text(72, 30, 17, ORANGE, "SKILL", 700) +
			text(72, 82, 27, "#FFFFFF", "ask-matt", 700) +
			text(72, 122, 16, DIM, `hold: ${WHAT_NEXT}`),
	);
}
