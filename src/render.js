// Draws 144x144 SVG key faces for each metric.
export const ORANGE = "#D97757";
const BG = "#1F1E1D";
export const DIM = "#9B9893";
export const TRACK = "#3A3836";
export const GREEN = "#57AB5A";
export const AMBER = "#E3B341";
export const RED = "#E5534B";
const FONT = "Segoe UI, Helvetica, Arial, sans-serif";

export function formatTokens(n) {
	if (n >= 1e9) return `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1)}B`;
	if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M`;
	if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
	return String(n);
}

export function formatDuration(ms) {
	const mins = Math.max(0, Math.round(ms / 60000));
	const h = Math.floor(mins / 60);
	const m = mins % 60;
	return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/**
 * Wraps `text` into at most `maxLines` lines of `width` characters, breaking
 * at spaces where it can. A word longer than a line is broken mid-word. What
 * doesn't fit ends the last line with …
 */
export function wrapLines(text, width, maxLines) {
	const lines = [];
	let line = "";
	for (let word of String(text).trim().split(/\s+/).filter(Boolean)) {
		if (line && line.length + 1 + word.length <= width) {
			line += ` ${word}`;
			continue;
		}
		if (line) lines.push(line);
		while (word.length > width) {
			lines.push(word.slice(0, width));
			word = word.slice(width);
		}
		line = word;
	}
	if (line) lines.push(line);
	if (lines.length <= maxLines) return lines;
	// Cut the rest to fit, with no space left dangling before the …
	const rest = lines.slice(maxLines - 1).join(" ");
	return [...lines.slice(0, maxLines - 1), `${rest.slice(0, width - 1).trimEnd()}…`];
}

export function text(x, y, size, fill, content, weight = 400) {
	return `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(content)}</text>`;
}

export function key(body, background = BG) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${background}"/>${body}</svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Big value in the middle, a label above and a detail line below. */
export function card(label, value, detail, valueColor = "#FFFFFF") {
	const size = value.length > 7 ? 28 : value.length > 5 ? 34 : 44;
	return key(
		text(72, 30, 17, ORANGE, label, 700) +
			text(72, 86, size, valueColor, value, 700) +
			text(72, 122, 17, DIM, detail),
	);
}

/** Characters of a project name that fit on a key's one normal-size top line. */
export const PROJECT_CHARS = 13;
/** The most lines a gauge's label can take: two, for a session title. */
export const MAX_LABEL_LINES = 2;
/** Size of a gauge's one-line label, in pixels. */
const LABEL_PX = 16;

/**
 * The Title size setting a key with a session title has: the title's text
 * size in pixels, and how many characters of it fit on one line at that
 * size. Medium is the default.
 */
const TITLE_SIZES = {
	small: { px: 12, chars: 17 },
	medium: { px: 14, chars: 16 },
	large: { px: 16, chars: 14 },
};

/**
 * A session title laid out by a key's Title size and Title lines settings
 * ("1" for one line; two otherwise): `{ label, labelSize }`, ready for a
 * gauge or labelLines.
 */
export function titleLabel(title, { titleSize, titleLines } = {}) {
	const size = TITLE_SIZES[titleSize] ?? TITLE_SIZES.medium;
	return { label: wrapLines(title, size.chars, titleLines === "1" ? 1 : MAX_LABEL_LINES), labelSize: size.px };
}

/**
 * A key's label: one line at the usual size, or an array of up to two lines
 * at `size` pixels (a session title), stacked above the headline.
 */
export function labelLines(label, fill, size = LABEL_PX) {
	const lines = !Array.isArray(label)
		? [text(72, 28, LABEL_PX, fill, label, 700)]
		: label.length === 1
			? [text(72, 28, size, fill, label[0], 700)]
			: label.slice(0, MAX_LABEL_LINES).map((l, i) => text(72, 7 + size + i * (size + 2), size, fill, l, 700));
	return `<g class="label">${lines.join("")}</g>`;
}

/** Width of a full bar on a gauge face, in pixels. */
const BAR_W = 112;
/** Width of a gauge's tick mark, in pixels. */
const TICK_W = 3;

/**
 * A label on top, a headline, a bar filled to `fill` (0 to 1) and a detail
 * line. An empty bar keeps a sliver so its color still shows. `background`
 * and `textColor` repaint the whole face, for a key that has to grab attention.
 * `tick`, from 0 to 1, marks a point along the bar; null draws none.
 * `label` is one line, or an array of up to two lines (a session title) at
 * `labelSize` pixels. `badge`, such as "+2", sits at the headline's top right.
 */
export function gauge({ label, labelSize = LABEL_PX, headline, headlineColor = "#FFFFFF", fill, barColor, detail, background = BG, textColor = null, tick = null, badge = null }) {
	const barW = Math.max(4, Math.round(BAR_W * Math.min(Math.max(fill, 0), 1)));
	// A thin white mark across the bar at `tick` (0 to 1), edged in the
	// background color so it shows on every bar color and on the track.
	const tickX = tick === null ? null : 16 + BAR_W * Math.min(Math.max(tick, 0), 1) - TICK_W / 2;
	const size = headline.length > 7 ? 26 : headline.length > 5 ? 32 : 40;
	return key(
		labelLines(label, textColor ?? ORANGE, labelSize) +
			text(72, 74, size, headlineColor, headline, 700) +
			`<rect x="16" y="88" width="${BAR_W}" height="10" rx="5" fill="${TRACK}"/>` +
			`<rect x="16" y="88" width="${barW}" height="10" rx="5" fill="${barColor}"/>` +
			(tickX === null
				? ""
				: `<rect class="tick" x="${tickX}" y="84" width="${TICK_W}" height="18" rx="1" fill="#FFFFFF" stroke="${background}" stroke-width="1"/>`) +
			text(72, 124, 16, textColor ?? DIM, detail) +
			(badge ? `<g class="badge">${text(126, 50, 15, textColor ?? AMBER, badge, 700)}</g>` : ""),
		background,
	);
}

export function renderToday(stats) {
	const t = stats?.today;
	if (!t) return card("TODAY", "—", "no data", DIM);
	return card("TODAY", formatTokens(t.tokens), `${t.requests} req · ${formatTokens(t.output)} out`);
}

export function renderWindow(stats) {
	const w = stats?.window;
	if (!w) return card("5H WINDOW", "idle", "no active window", DIM);
	return card("5H WINDOW", formatDuration(w.msLeft), `${formatTokens(w.tokens)} tok · ${w.requests} req`);
}
