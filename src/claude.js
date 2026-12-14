// Starts Claude Code in the background: to print its `/usage` report (ADR 0004),
// or its list of live sessions (ADR 0006).
import { execFile } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** The longest a read may take before it's given up on. */
export const READ_TIMEOUT_MS = 30 * 1000;
/** Listing sessions takes under a second; give up well before the next poll would start. */
const AGENTS_TIMEOUT_MS = 10 * 1000;
/** The most output a read may produce, far above the few kilobytes a report takes. */
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

// --safe-mode keeps the user's hooks and MCP servers out of the read, and
// --no-session-persistence stops each read leaving a session behind in
// `claude --resume`. Neither changes the report.
const USAGE_ARGS = ["-p", "/usage", "--output-format", "stream-json", "--verbose", "--safe-mode", "--no-session-persistence"];

/**
 * Where the native installer puts Claude Code, for when it isn't on the PATH.
 * On Windows only claude.exe is found: an npm install's claude.cmd can't be
 * started without a shell.
 */
const installedClaude = () => join(homedir(), ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude");

function run(command, args, timeout) {
	return new Promise((resolve, reject) => {
		const child = execFile(
			command,
			args,
			{ cwd: tmpdir(), timeout, windowsHide: true, maxBuffer: MAX_OUTPUT_BYTES },
			(err, stdout) => (err ? reject(err) : resolve(stdout)),
		);
		// Claude Code waits on piped input before it answers a prompt.
		child.stdin?.end();
	});
}

/**
 * Runs Claude Code with `args` and resolves with what it printed. Rejects if
 * it exits with an error or runs past `timeout`, and with an ENOENT error if
 * it's neither on the PATH nor where the native installer puts it.
 */
async function runClaude(args, timeout) {
	try {
		return await run("claude", args, timeout);
	} catch (err) {
		if (err?.code !== "ENOENT") throw err;
		return run(installedClaude(), args, timeout);
	}
}

/** Runs the `/usage` read and resolves with what Claude Code printed. */
export const launchClaude = () => runClaude(USAGE_ARGS, READ_TIMEOUT_MS);

/** Resolves with what `claude agents --json` printed: the live sessions, as JSON. */
export const listAgents = () => runClaude(["agents", "--json"], AGENTS_TIMEOUT_MS);
