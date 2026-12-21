import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLUMNS, FOLDER_KEYS, FOLDERS, ROWS, folderPositions, mainPositions, profileFiles, profileZip } from "../src/profile.js";

const plugin = "com.jamiebono.claude-deck.sdPlugin";
const manifest = JSON.parse(readFileSync(new URL(`../${plugin}/manifest.json`, import.meta.url), "utf8"));

/** How a key reads on the deck: a plugin key by its action, anything else by its title. */
const label = (key) => (key.kind === "deck" ? key.id : key.title);

test("the main page: sessions on top, Attention and your top skills, then the presses", () => {
	const keys = mainPositions();
	const across = Array.from({ length: COLUMNS }, (_, x) => x);
	const rows = Array.from({ length: ROWS }, (_, y) => across.map((x) => label(keys[`${x},${y}`])));
	assert.deepEqual(rows, [
		["session-status", "session-status", "session-status", "session-status", "session-status"],
		["attention", "ask-matt", "implement", "wayfinder", "pending"],
		["/clear", "Gauges", "Skills", "deny", "approve"],
	]);
	assert.deepEqual([0, 1, 2, 3, 4].map((x) => keys[`${x},0`].settings.slot), [1, 2, 3, 4, 5]);
});

test("ask-matt is the plugin's own key, so a long press can ask what next", () => {
	const keys = mainPositions();
	assert.equal(keys["1,1"].kind, "deck");
	assert.equal(keys["1,1"].action, "com.jamiebono.claude-deck.ask-matt");
});

test("a skill key types the command and stops, so you can add what it's for; /clear sends Enter", () => {
	const keys = mainPositions();
	assert.equal(keys["2,1"].text, "/mattpocock-skills:implement ");
	assert.equal(keys["2,1"].enter, false);
	assert.equal(keys["0,2"].text, "/clear");
	assert.equal(keys["0,2"].enter, true);
});

test("the Gauges folder holds every limit and gauge left off the main page", () => {
	const keys = folderPositions("Gauges");
	assert.equal(keys["0,0"].kind, "back");
	assert.deepEqual(
		["1,0", "2,0", "3,0"].map((p) => keys[p].settings.limit),
		["fiveHour", "weekly", "fable"],
	);
	assert.deepEqual(["4,0", "0,1", "1,1"].map((p) => label(keys[p])), ["window", "context", "service-health"]);
});

test("the Skills folder ends with Esc and Win+H dictation", () => {
	const keys = folderPositions("Skills");
	const esc = Object.values(keys).find((k) => k.title === "Esc");
	const dictate = Object.values(keys).find((k) => k.title === "dictate");
	assert.deepEqual([esc.vk, esc.win], [27, false]);
	assert.deepEqual([dictate.vk, dictate.win], [72, true]);
});

test("each folder fits on one page beside its back key", () => {
	assert.equal(FOLDER_KEYS, 14);
	for (const keys of Object.values(FOLDERS)) assert.ok(keys.length <= FOLDER_KEYS);
});

test("every plugin key in the profile is an action the manifest declares", () => {
	const declared = new Set(manifest.Actions.map((a) => a.UUID));
	const keys = [...Object.values(mainPositions()), ...Object.keys(FOLDERS).flatMap((f) => Object.values(folderPositions(f)))];
	for (const key of keys.filter((k) => k.kind === "deck")) assert.ok(declared.has(key.action), key.action);
});

test("each folder key opens a page that's in the profile", () => {
	const files = profileFiles();
	const pages = Object.keys(files).filter((p) => /\/Profiles\/[^/]+\/manifest\.json$/.test(p));
	for (const path of pages) {
		for (const key of Object.values(JSON.parse(files[path]).Controllers[0].Actions ?? {})) {
			if (key.UUID !== "com.elgato.streamdeck.profile.openchild") continue;
			const id = key.Settings.ProfileUUID.toUpperCase();
			assert.ok(pages.some((p) => p.includes(`/Profiles/${id}/`)), `no page for folder ${key.States[0].Title}`);
		}
	}
});

test("the manifest offers the profile for the 15-key Stream Deck, without switching to it", () => {
	assert.deepEqual(manifest.Profiles, [{ Name: "profiles/claude-deck", DeviceType: 0, DontAutoSwitchWhenInstalled: true }]);
});

test("the committed profile file matches the layout (npm run profile rebuilds it)", () => {
	const committed = readFileSync(new URL(`../${plugin}/profiles/claude-deck.streamDeckProfile`, import.meta.url));
	assert.ok(committed.equals(profileZip()));
});

test("every Text, Hotkey and folder key shows its own icon, not the app's title", () => {
	const files = profileFiles();
	const pages = Object.keys(files).filter((p) => /\/Profiles\/[^/]+\/manifest\.json$/.test(p));
	const drawn = ["com.elgato.streamdeck.system.text", "com.elgato.streamdeck.system.hotkey", "com.elgato.streamdeck.profile.openchild"];
	let count = 0;
	for (const path of pages) {
		for (const key of Object.values(JSON.parse(files[path]).Controllers[0].Actions ?? {})) {
			if (!drawn.includes(key.UUID)) continue;
			count++;
			const [{ Image, ShowTitle }] = key.States;
			assert.equal(ShowTitle, false);
			const image = path.replace("manifest.json", Image);
			assert.ok(files[image]?.startsWith("<svg"), `no icon for ${key.States[0].Title}`);
		}
	}
	// 3 Text and 2 folder keys on the main page, 9 Text and 2 Hotkey keys in Skills.
	assert.equal(count, 16);
});
