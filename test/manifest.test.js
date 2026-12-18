// Adding a key touches the manifest, the plugin and the README. These catch the
// mechanical half of keeping them in step; whether the README's sentences are
// still true is left to review (CODING_STANDARDS.md).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const { Actions: actions } = JSON.parse(read("com.jamiebono.claude-deck.sdPlugin/manifest.json"));

test("every action in the manifest has a row in the README's key table", () => {
	const rows = [...read("README.md").matchAll(/^\| \*\*(.+?)\*\* \|/gm)].map((m) => m[1]);
	for (const { Name } of actions) assert.ok(rows.includes(Name), `README key table has no row for ${Name}`);
});

test("every action in the manifest is registered by the plugin", () => {
	const plugin = read("src/plugin.js");
	for (const { UUID } of actions) assert.ok(plugin.includes(`"${UUID}"`), `src/plugin.js never names ${UUID}`);
});
