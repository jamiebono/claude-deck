// Starts Claude Code in the background to print its `/usage` report (ADR 0004).
import { execFile } from "node:child_process";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";

/** The longest a read may take before it's given up on. */
export const READ_TIMEOUT_MS = 30 * 1000;
/** The most output a read may produce, far above the few kilobytes a report takes. */
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

// --safe-mode keeps the user's hooks and MCP servers out of the read, and
// --no-session-persistence stops each read leaving a session behind in
// `claude --resume`. Neither changes the report.
const ARGS = ["-p", "/usage", "--output-format", "stream-json", "--verbose", "--safe-mode", "--no-session-persistence"];

/**
 * Where the native installer puts Claude Code, for when it isn't on the PATH.
 * On Windows only claude.exe is found: an npm install's claude.cmd can't be
 * started without a shell.
 */
const installedClaude = () => join(homedir(), ".local", "bin", process.platform === "win32" ? "claude.exe" : "claude");

function run(command) {
	return new Promise((resolve, reject) => {
		const child = execFile(
			command,
			ARGS,
			{ cwd: tmpdir(), timeout: READ_TIMEOUT_MS, windowsHide: true, maxBuffer: MAX_OUTPUT_BYTES },
			(err, stdout) => (err ? reject(err) : resolve(stdout)),
		);
		// Claude Code waits on piped input before it answers a prompt.
		child.stdin?.end();
	});
}

/**
 * Runs the read and resolves with what Claude Code printed. Rejects if it
 * exits with an error or runs past READ_TIMEOUT_MS, and with an ENOENT error
 * if it's neither on the PATH nor where the native installer puts it.
 */
export async function launchClaude() {
	try {
		return await run("claude");
	} catch (err) {
		if (err?.code !== "ENOENT") throw err;
		return run(installedClaude());
	}
}
