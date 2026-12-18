// The faces of the Pending, Approve and Deny keys, which answer held
// permission prompts from the deck (ADR 0007). Pure: the held prompts, the
// Session Status slots and the hook's status go in; SVG key faces come out.
import { AMBER, DIM, GREEN, ORANGE, RED, card, clip, key, text } from "./render.js";
import { APPROVAL_PORT } from "./hook-settings.js";
import { HOLD_TO_APPROVE_MS } from "./approve-hold.js";

/** The most characters of the tool name that fit as the Pending headline. */
const TOOL_CHARS = 9;
/** The most characters of the slot and folder that fit on the Pending top line. */
const LABEL_CHARS = 15;
/** The most characters of the preview that fit on the bottom line. */
const PREVIEW_CHARS = 16;

/** The last part of a folder path, either slash. */
const folderName = (cwd) => (cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() ?? "" : "");

/**
 * The Pending key: the oldest held permission prompt, from `held` (oldest
 * first, as ApprovalQueue.held() gives it). Its top line is the session's
 * slot from `slots` (the Session Status board's) and its folder; a `+N`
 * badge counts the other prompts waiting.
 */
export function pendingFace(held, slots) {
	const [oldest] = held;
	if (!oldest) return card("PENDING", "—", "nothing waiting", DIM);
	const slot = slots.find((s) => s.sessionId === oldest.sessionId);
	const folder = slot?.project || folderName(oldest.cwd);
	const label = slot && folder ? `${slot.slot} · ${folder}` : folder || "PENDING";
	const tool = clip(oldest.tool || "tool", TOOL_CHARS);
	const size = tool.length > 7 ? 28 : tool.length > 5 ? 34 : 40;
	const others = held.length - 1;
	return key(
		text(72, 28, 15, ORANGE, clip(label, LABEL_CHARS), 700) +
			text(72, 82, size, "#FFFFFF", tool, 700) +
			text(72, 122, 15, DIM, clip(oldest.preview || "", PREVIEW_CHARS)) +
			(others > 0 ? `<g class="badge">${text(124, 54, 16, AMBER, `+${others}`, 700)}</g>` : ""),
	);
}

/**
 * The Approve key. `status` is the hook's: `{ installed, portFailure }`.
 * A missing hook or a taken port shows a warning, since then
 * nothing can be pending. `remaining` is the milliseconds left in a hold in
 * progress, or null.
 */
export function approveFace({ pending, status, remaining }) {
	if (!status.installed) return card("APPROVE", "no hook", "see settings", AMBER);
	if (status.portFailure) return card("APPROVE", "port?", `${APPROVAL_PORT} taken`, AMBER);
	if (!pending) return card("APPROVE", "approve", "nothing waiting", DIM);
	if (remaining !== null) return card("APPROVE", (Math.ceil(remaining / 100) / 10).toFixed(1), "keep holding", GREEN);
	return card("APPROVE", "approve", `hold ${HOLD_TO_APPROVE_MS / 1000} second`, GREEN);
}

/** The Deny key: lit while a permission prompt is pending. */
export function denyFace({ pending }) {
	if (!pending) return card("DENY", "deny", "nothing waiting", DIM);
	return card("DENY", "deny", "tap to deny", RED);
}
