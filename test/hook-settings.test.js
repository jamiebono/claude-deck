import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HookSettings, HOOK_URL, userSettingsPath } from "../src/hook-settings.js";
import { homedir } from "node:os";

/** The entry the plugin adds, as ADR 0007 and issue #25 describe it. */
const ENTRY = { matcher: "*", hooks: [{ type: "http", url: HOOK_URL, timeout: 600 }] };

/** A settings.json in a fresh temp folder, holding `content` (a string, an object, or nothing). */
async function settingsFile(content) {
	const dir = await mkdtemp(join(tmpdir(), "claude-deck-hook-"));
	const path = join(dir, "settings.json");
	if (content !== undefined) await writeFile(path, typeof content === "string" ? content : JSON.stringify(content, null, 2));
	return { path, dir, settings: new HookSettings({ path }), read: async () => JSON.parse(await readFile(path, "utf8")) };
}

test("the hook URL is the fixed loopback port's /permission path", () => {
	assert.equal(HOOK_URL, "http://127.0.0.1:47619/permission");
});

test("install adds the entry to a file with no hooks, keeping its other keys", async () => {
	const f = await settingsFile({ model: "opus", permissions: { allow: ["Bash(ls)"] } });
	await f.settings.install();
	assert.deepEqual(await f.read(), {
		model: "opus",
		permissions: { allow: ["Bash(ls)"] },
		hooks: { PermissionRequest: [ENTRY] },
	});
	await rm(f.dir, { recursive: true });
});

test("install adds the entry next to the user's own hooks, leaving them as they were", async () => {
	const theirs = { matcher: "Bash", hooks: [{ type: "command", command: "audit.sh" }] };
	const stop = [{ hooks: [{ type: "command", command: "notify.sh" }] }];
	const f = await settingsFile({ hooks: { PermissionRequest: [theirs], Stop: stop } });
	await f.settings.install();
	assert.deepEqual((await f.read()).hooks, { PermissionRequest: [theirs, ENTRY], Stop: stop });
	await rm(f.dir, { recursive: true });
});

test("installing twice leaves one entry and doesn't rewrite the file", async () => {
	const f = await settingsFile({ model: "opus" });
	await f.settings.install();
	const once = await readFile(f.path, "utf8");
	await writeFile(f.path, once.replace("\n", "\n\n")); // a byte-for-byte marker: a rewrite would drop it
	const marked = await readFile(f.path, "utf8");
	await f.settings.install();
	assert.equal(await readFile(f.path, "utf8"), marked);
	assert.equal((await f.read()).hooks.PermissionRequest.length, 1);
	await rm(f.dir, { recursive: true });
});

test("install backs the file up first, as it was", async () => {
	const original = '{\n\t"model": "opus"\n}\n';
	const f = await settingsFile(original);
	await f.settings.install();
	assert.equal(await readFile(`${f.path}.claude-deck.bak`, "utf8"), original);
	await rm(f.dir, { recursive: true });
});

test("install creates settings.json when there is none, with no backup", async () => {
	const f = await settingsFile();
	await f.settings.install();
	assert.deepEqual(await f.read(), { hooks: { PermissionRequest: [ENTRY] } });
	assert.equal(existsSync(`${f.path}.claude-deck.bak`), false);
	await rm(f.dir, { recursive: true });
});

test("remove deletes only the plugin's entry, keeping the user's hooks", async () => {
	const theirs = { matcher: "Bash", hooks: [{ type: "command", command: "audit.sh" }] };
	const f = await settingsFile({ model: "opus", hooks: { PermissionRequest: [theirs, ENTRY] } });
	await f.settings.remove();
	assert.deepEqual(await f.read(), { model: "opus", hooks: { PermissionRequest: [theirs] } });
	await rm(f.dir, { recursive: true });
});

test("install then remove leaves the file's keys as they were", async () => {
	const f = await settingsFile({ model: "opus" });
	await f.settings.install();
	await f.settings.remove();
	assert.deepEqual(await f.read(), { model: "opus" });
	await rm(f.dir, { recursive: true });
});

test("remove leaves a hook the user put in the plugin's group", async () => {
	const theirs = { type: "command", command: "log.sh" };
	const f = await settingsFile({ hooks: { PermissionRequest: [{ ...ENTRY, hooks: [...ENTRY.hooks, theirs] }] } });
	await f.settings.remove();
	assert.deepEqual((await f.read()).hooks, { PermissionRequest: [{ matcher: "*", hooks: [theirs] }] });
	await rm(f.dir, { recursive: true });
});

test("remove with no entry, or no file, changes nothing", async () => {
	const f = await settingsFile('{ "model": "opus" }');
	await f.settings.remove();
	assert.equal(await readFile(f.path, "utf8"), '{ "model": "opus" }');
	const none = await settingsFile();
	await none.settings.remove();
	assert.equal(existsSync(none.path), false);
	await rm(f.dir, { recursive: true });
	await rm(none.dir, { recursive: true });
});

test("a file that isn't valid JSON is left untouched, and both buttons say why", async () => {
	const broken = '{ "model": "opus", }';
	const f = await settingsFile(broken);
	await assert.rejects(f.settings.install(), /isn't valid JSON/);
	await assert.rejects(f.settings.remove(), /isn't valid JSON/);
	assert.equal(await readFile(f.path, "utf8"), broken);
	assert.equal(existsSync(`${f.path}.claude-deck.bak`), false);
	await rm(f.dir, { recursive: true });
});

test("status says whether the entry is installed, or why the file can't be read", async () => {
	const f = await settingsFile({ model: "opus" });
	assert.deepEqual(await f.settings.status(), { installed: false, error: null });
	await f.settings.install();
	assert.deepEqual(await f.settings.status(), { installed: true, error: null });
	await writeFile(f.path, "{");
	const { installed, error } = await f.settings.status();
	assert.equal(installed, false);
	assert.match(error, /isn't valid JSON/);
	await rm(f.dir, { recursive: true });
});

test("the settings file is in $CLAUDE_CONFIG_DIR when it's set, else in ~/.claude", () => {
	assert.equal(userSettingsPath({ CLAUDE_CONFIG_DIR: join("x", "cfg") }), join("x", "cfg", "settings.json"));
	assert.equal(userSettingsPath({}), join(homedir(), ".claude", "settings.json"));
});

test("a hooks value that isn't an object is left untouched, with an error a person can act on", async () => {
	const f = await settingsFile({ hooks: "none" });
	await assert.rejects(f.settings.install(), /left untouched/);
	assert.deepEqual(await f.read(), { hooks: "none" });
	await rm(f.dir, { recursive: true });
});
