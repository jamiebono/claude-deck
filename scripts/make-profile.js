// Writes the default profile (src/profile.js) into the plugin, where the
// manifest's Profiles entry offers it on install.
import { mkdir, writeFile } from "node:fs/promises";
import { profileZip } from "../src/profile.js";

const dir = "com.jamiebono.claude-deck.sdPlugin/profiles";
await mkdir(dir, { recursive: true });
await writeFile(`${dir}/claude-deck.streamDeckProfile`, profileZip());
console.log(`wrote ${dir}/claude-deck.streamDeckProfile`);
