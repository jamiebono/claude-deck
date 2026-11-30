// Renders the plugin icon SVG to the PNG sizes the manifest's "Icon" requires.
import { readFile, writeFile } from "node:fs/promises";
import { Resvg } from "@resvg/resvg-js";

const dir = "com.jamiebono.claude-deck.sdPlugin/imgs/plugin";
const svg = await readFile(`${dir}/icon.svg`, "utf8");
for (const [name, width] of [["icon.png", 256], ["icon@2x.png", 512]]) {
	const png = new Resvg(svg, { fitTo: { mode: "width", value: width } }).render().asPng();
	await writeFile(`${dir}/${name}`, png);
	console.log(`wrote ${dir}/${name}`);
}
