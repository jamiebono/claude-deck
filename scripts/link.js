// Points Stream Deck at this checkout's plugin folder, so the deck runs what's
// built here. Run it again from another checkout or worktree to switch: the
// Stream Deck CLI won't link over an existing link, so this unlinks first.
import { execFileSync } from "node:child_process";
import { lstatSync, readlinkSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

const UUID = "com.jamiebono.claude-deck";
const folder = resolve(`${UUID}.sdPlugin`);
const cli = resolve("node_modules/@elgato/cli/bin/streamdeck.mjs");

/** Where Stream Deck keeps its plugins on this computer. */
const pluginsDir =
	process.platform === "win32"
		? join(process.env.APPDATA ?? join(homedir(), "AppData", "Roaming"), "Elgato", "StreamDeck", "Plugins")
		: join(homedir(), "Library", "Application Support", "com.elgato.StreamDeck", "Plugins");
const installed = join(pluginsDir, `${UUID}.sdPlugin`);

const streamdeck = (...args) => execFileSync(process.execPath, [cli, ...args], { stdio: "inherit" });
/** Whether two paths are the same folder. A link to a deleted folder is no folder. */
function same(a, b) {
	try {
		return realpathSync(a).toLowerCase() === realpathSync(b).toLowerCase();
	} catch {
		return false;
	}
}

let entry = null;
try {
	entry = lstatSync(installed);
} catch {
	// Nothing installed or linked yet.
}

if (entry && !entry.isSymbolicLink()) {
	// A release installed from a .streamDeckPlugin file, not a link: leave it to the user.
	console.error(`Claude Deck is installed from a release at ${installed}.`);
	console.error("Remove it in the Stream Deck app (Preferences > Plugins) first, then run npm run link again.");
	process.exit(1);
}

if (entry && same(installed, folder)) {
	console.log(`Stream Deck already runs Claude Deck from ${folder}.`);
} else {
	if (entry) {
		console.log(`Switching Stream Deck from ${readlinkSync(installed)} to ${folder}.`);
		streamdeck("unlink", UUID);
	}
	streamdeck("link", `${UUID}.sdPlugin`);
}
console.log("Quit and reopen the Stream Deck app to load this build.");
