import assert from "node:assert/strict";

/** Reads what a person sees on a key face: texts top to bottom, and the bar. */
export function read(face) {
	assert.match(face, /^data:image\/svg\+xml,/);
	const svg = decodeURIComponent(face.split(",")[1]);
	const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
	// A +N badge sits apart from the face's three lines.
	const badge = svg.match(/<g class="badge"><text[^>]*>([^<]*)<\/text><\/g>/);
	const plain = svg.replace(/<g class="badge">.*?<\/g>/, "");
	const texts = [...plain.matchAll(/<text[^>]*fill="([^"]+)"[^>]*>([^<]*)<\/text>/g)];
	const rects = [...svg.matchAll(/<rect[^>]*?(?:width="(\d+)")[^>]*?fill="([^"]+)"/g)];
	const bar = rects.length >= 3 ? rects[2] : null; // background, track, fill
	// The pace tick, as a share of the bar's length from its left end.
	const tick = svg.match(/<rect class="tick" x="([\d.]+)" [^>]*width="([\d.]+)"/);
	return {
		background: rects[0]?.[2] ?? null,
		title: texts[0] && unescape(texts[0][2]),
		headline: texts[1] && unescape(texts[1][2]),
		headlineColor: texts[1]?.[1],
		detail: texts[2] && unescape(texts[2][2]),
		barWidth: bar ? Number(bar[1]) : null,
		barColor: bar ? bar[2] : null,
		badge: badge ? unescape(badge[1]) : null,
		tick: tick ? (Number(tick[1]) + Number(tick[2]) / 2 - 16) / 112 : null,
	};
}
