// Types text into whichever window has focus, as the Stream Deck app's own
// Text key does (ADR 0012). The plugin has no keyboard of its own, so it asks
// the system: WScript.Shell's SendKeys through PowerShell on Windows, System
// Events through osascript on macOS.
import { execFile } from "node:child_process";

/** Typing a line takes well under a second; give up long before a second press could pile up behind it. */
const TYPING_TIMEOUT_MS = 10 * 1000;

/** Where Windows typing reads its keys from, so the text never has to be quoted into a command line. */
const KEYS_VARIABLE = "CLAUDE_DECK_KEYS";

/**
 * `text` as SendKeys keys: the characters SendKeys reads as commands
 * (+ ^ % ~ for Shift, Ctrl, Alt and Enter, and brackets for groups and key
 * names) go in braces so they type as themselves.
 */
export const sendKeysText = (text) => text.replace(/[+^%~(){}[\]]/g, (c) => `{${c}}`);

/** macOS: type the first argument, then press Return when there's a second. */
const APPLESCRIPT = [
	"on run argv",
	'tell application "System Events"',
	"keystroke (item 1 of argv)",
	"if (count of argv) > 1 then key code 36",
	"end tell",
	"end run",
];

/**
 * The command that types `text`, then Enter when `enter`, on `platform`:
 * `{ command, args, env }`, with `env` the variables to add. Throws on a
 * platform the plugin can't type on.
 */
export function typingCommand(text, { enter = false, platform = process.platform } = {}) {
	if (platform === "win32") {
		return {
			command: "powershell.exe",
			args: ["-NoProfile", "-NonInteractive", "-Command", `(New-Object -ComObject WScript.Shell).SendKeys($env:${KEYS_VARIABLE})`],
			env: { [KEYS_VARIABLE]: sendKeysText(text) + (enter ? "{ENTER}" : "") },
		};
	}
	if (platform === "darwin") {
		return {
			command: "osascript",
			args: [...APPLESCRIPT.flatMap((line) => ["-e", line]), text, ...(enter ? ["enter"] : [])],
			env: {},
		};
	}
	throw new Error(`typing isn't supported on ${platform}`);
}

/** Types `text` into the focused window, then Enter when `enter`. Resolves once it's typed; rejects if it couldn't be. */
export function typeText(text, { enter = false } = {}) {
	const { command, args, env } = typingCommand(text, { enter });
	return new Promise((resolve, reject) => {
		const child = execFile(
			command,
			args,
			{ env: { ...process.env, ...env }, timeout: TYPING_TIMEOUT_MS, windowsHide: true },
			(err) => (err ? reject(err) : resolve()),
		);
		child.stdin?.end();
	});
}
