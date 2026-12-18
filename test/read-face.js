import assert from "node:assert/strict";

/** Reads what a person sees on a key face: texts top to bottom, and the bar. */
export function read(face) {
	assert.match(face, /^data:image\/svg\+xml,/);
	const svg = decodeURIComponent(face.split(",")[1]);
	const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
	// A +N badge sits apart from the face's three lines.
	const badge = svg.match(/<g class="badge"><text[^>]*>([^<]*)<\/text><\/g>/);
	// A gauge's label may be one or two lines.
	const label = svg.match(/<g class="label">(.*?)<\/g>/);
	const labelLines = label ? [...label[1].matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => unescape(m[1])) : null;
	const plain = svg.replace(/<g class="badge">.*?<\/g>/, "").replace(/<g class="label">.*?<\/g>/, "");
	// With the label taken out, the headline is the first text left, not the second.
	const labelOffset = labelLines ? -1 : 0;
	const texts = [...plain.matchAll(/<text[^>]*fill="([^"]+)"[^>]*>([^<]*)<\/text>/g)];
	const rects = [...svg.matchAll(/<rect[^>]*?(?:width="(\d+)")[^>]*?fill="([^"]+)"/g)];
	const bar = rects.length >= 3 ? rects[2] : null; // background, track, fill
	// The pace tick, as a share of the bar's length from its left end.
	const tick = svg.match(/<rect class="tick" x="([\d.]+)" [^>]*width="([\d.]+)"/);
	return {
		background: rects[0]?.[2] ?? null,
		title: labelLines ? labelLines.join(" ") : texts[0] && unescape(texts[0][2]),
		labelLines,
		// The label text's size in pixels.
		labelSize: label ? Number(label[1].match(/font-size="(\d+)"/)?.[1]) : null,
		headline: texts[labelOffset + 1] && unescape(texts[labelOffset + 1][2]),
		headlineColor: texts[labelOffset + 1]?.[1],
		detail: texts[labelOffset + 2] && unescape(texts[labelOffset + 2][2]),
		barWidth: bar ? Number(bar[1]) : null,
		barColor: bar ? bar[2] : null,
		badge: badge ? unescape(badge[1]) : null,
		tick: tick ? (Number(tick[1]) + Number(tick[2]) / 2 - 16) / 112 : null,
	};
}
