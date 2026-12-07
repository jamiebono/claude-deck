// Packs the plugin into dist/Claude-Deck-<version>.streamDeckPlugin for sharing,
// with the version from package.json. `streamdeck pack` rewrites the manifest of
// the folder it packs, so it packs a copy and the repo's folder stays as it is.
// The pack itself leaves out the logs folder and drops the manifest's Nodejs
// "Debug" setting.
import { execFileSync } from "node:child_process";
import { cp, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const plugin = "com.jamiebono.claude-deck.sdPlugin";
const cli = "node_modules/@elgato/cli/bin/streamdeck.mjs";
const { version } = JSON.parse(await readFile("package.json", "utf8"));

const stage = await mkdtemp(join(tmpdir(), "claude-deck-pack-"));
try {
	const copy = join(stage, plugin);
	await cp(plugin, copy, { recursive: true });
	execFileSync(process.execPath, [cli, "pack", copy, "-o", stage, "--version", version, "--no-update-check"], {
		stdio: "inherit",
	});

	const file = join("dist", `Claude-Deck-${version}.streamDeckPlugin`);
	await rm(file, { force: true });
	await cp(join(stage, "com.jamiebono.claude-deck.streamDeckPlugin"), file);
	console.log(`wrote ${file}`);
} finally {
	await rm(stage, { recursive: true, force: true });
}
