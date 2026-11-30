import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const bundle = "com.jamiebono.claude-deck.sdPlugin/bin/plugin.js";

// The unit tests import src/ directly, so they can't catch bundling problems such as
// CommonJS dependencies calling require() inside the ESM bundle. Start the real bundle
// and make sure it gets past loading.
test("built plugin bundle loads without crashing", { skip: !existsSync(bundle) && "run npm run build first" }, async () => {
	const child = spawn(process.execPath, [bundle, "-port", "1", "-pluginUUID", "test", "-registerEvent", "registerPlugin", "-info", "{}"]);
	let stderr = "";
	child.stderr.on("data", (d) => (stderr += d));
	const exitCode = await new Promise((resolve) => {
		const timer = setTimeout(() => {
			child.kill();
			resolve(null);
		}, 1500);
		child.on("exit", (code) => {
			clearTimeout(timer);
			resolve(code);
		});
	});
	assert.ok(exitCode === null || exitCode === 0, `bundle exited with ${exitCode}:\n${stderr}`);
	assert.doesNotMatch(stderr, /Dynamic require|SyntaxError|ReferenceError/);
});
