// Adds and removes the plugin's one PermissionRequest hook in Claude Code's
// user settings.json, and nothing else in that file (ADR 0007).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/**
 * The loopback port the approval listener binds and the hook posts to. Fixed,
 * because it's written into settings.json; below the OS's ephemeral range so
 * outgoing connections don't take it.
 */
export const APPROVAL_PORT = 47619;

/** Where the hook posts each permission prompt. The plugin's entry is identified by this URL. */
export const HOOK_URL = `http://127.0.0.1:${APPROVAL_PORT}/permission`;

/** How long Claude Code waits on the hook, in seconds: its own ceiling is 10 minutes. */
export const HOOK_TIMEOUT_S = 600;

/** Added to settings.json's path for the copy Install makes before it edits. */
const BACKUP_SUFFIX = ".claude-deck.bak";

/** The plugin's entry under `hooks.PermissionRequest`. */
const entry = () => ({ matcher: "*", hooks: [{ type: "http", url: HOOK_URL, timeout: HOOK_TIMEOUT_S }] });

/**
 * Claude Code's user settings file: `settings.json` in `$CLAUDE_CONFIG_DIR`,
 * or in `.claude` in the home folder.
 */
export const userSettingsPath = (env = process.env) => join(env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"), "settings.json");

export class HookSettings {
	#path;

	constructor({ path = userSettingsPath() } = {}) {
		this.#path = path;
	}

	/**
	 * Adds the plugin's entry, after copying the file as it was to
	 * `settings.json.claude-deck.bak`. Changes nothing when the entry is
	 * already there. Creates the file when there is none. Rejects, leaving the
	 * file untouched, when it can't be read as settings.
	 */
	async install() {
		const text = await this.#read();
		const settings = text === null ? {} : parse(text);
		if (hasEntry(settings)) return;
		settings.hooks ??= {};
		if (!isObject(settings.hooks)) throw new Error(LAYOUT_ERROR);
		settings.hooks.PermissionRequest ??= [];
		if (!Array.isArray(settings.hooks.PermissionRequest)) throw new Error(LAYOUT_ERROR);
		settings.hooks.PermissionRequest.push(entry());
		if (text !== null) await writeFile(`${this.#path}${BACKUP_SUFFIX}`, text);
		await mkdir(dirname(this.#path), { recursive: true });
		await this.#write(settings);
	}

	/**
	 * Deletes the plugin's hook, then any group or list it leaves empty.
	 * Changes nothing when it isn't there. Rejects, leaving the file
	 * untouched, when it can't be read as settings.
	 */
	async remove() {
		const text = await this.#read();
		if (text === null) return;
		const settings = parse(text);
		if (!hasEntry(settings)) return;
		const { hooks } = settings;
		hooks.PermissionRequest = hooks.PermissionRequest.flatMap((g) => {
			if (!Array.isArray(g?.hooks) || !g.hooks.some(isOurs)) return [g];
			const rest = g.hooks.filter((h) => !isOurs(h));
			return rest.length > 0 ? [{ ...g, hooks: rest }] : [];
		});
		if (hooks.PermissionRequest.length === 0) delete hooks.PermissionRequest;
		if (Object.keys(hooks).length === 0) delete settings.hooks;
		await this.#write(settings);
	}

	/** `{ installed, error }`: whether the entry is there, or why the file can't be read. */
	async status() {
		try {
			const text = await this.#read();
			return { installed: text !== null && hasEntry(parse(text)), error: null };
		} catch (err) {
			return { installed: false, error: err?.message ?? String(err) };
		}
	}

	/** The file's text, or null when there is no file. */
	async #read() {
		try {
			return await readFile(this.#path, "utf8");
		} catch (err) {
			if (err?.code === "ENOENT") return null;
			throw err;
		}
	}

	#write(settings) {
		return writeFile(this.#path, `${JSON.stringify(settings, null, 2)}\n`);
	}
}

/** Why Install refused a settings.json whose hooks it can't add to. */
const LAYOUT_ERROR = "settings.json's hooks aren't laid out as Claude Code expects, so it was left untouched.";

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

/** settings.json's text as an object; throws a message a person can act on when it isn't one. */
function parse(text) {
	let settings;
	try {
		settings = JSON.parse(text);
	} catch {
		throw new Error("settings.json isn't valid JSON, so it was left untouched. Fix it, then try again.");
	}
	if (!isObject(settings)) throw new Error("settings.json isn't a JSON object, so it was left untouched.");
	return settings;
}

/** Whether some PermissionRequest group holds a hook posting to the plugin's URL. */
function hasEntry(settings) {
	const groups = settings?.hooks?.PermissionRequest;
	return Array.isArray(groups) && groups.some((g) => Array.isArray(g?.hooks) && g.hooks.some(isOurs));
}

/** Whether one hook is the plugin's, by its URL. */
const isOurs = (hook) => hook?.type === "http" && hook?.url === HOOK_URL;
