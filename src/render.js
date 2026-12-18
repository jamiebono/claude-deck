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

/** Width of a full bar on a gauge face, in pixels. */
const BAR_W = 112;
/** Width of a gauge's tick mark, in pixels. */
const TICK_W = 3;

/**
 * A label on top, a headline, a bar filled to `fill` (0 to 1) and a detail
 * line. An empty bar keeps a sliver so its color still shows. `background`
 * and `textColor` repaint the whole face, for a key that has to grab attention.
 * `tick`, from 0 to 1, marks a point along the bar; null draws none.
 */
export function gauge({ label, headline, headlineColor = "#FFFFFF", fill, barColor, detail, background = BG, textColor = null, tick = null }) {
	const barW = Math.max(4, Math.round(BAR_W * Math.min(Math.max(fill, 0), 1)));
	// A thin white mark across the bar at `tick` (0 to 1), edged in the
	// background color so it shows on every bar color and on the track.
	const tickX = tick === null ? null : 16 + BAR_W * Math.min(Math.max(tick, 0), 1) - TICK_W / 2;
	const size = headline.length > 7 ? 26 : headline.length > 5 ? 32 : 40;
	return key(
		text(72, 28, 16, textColor ?? ORANGE, label, 700) +
			text(72, 74, size, headlineColor, headline, 700) +
			`<rect x="16" y="88" width="${BAR_W}" height="10" rx="5" fill="${TRACK}"/>` +
			`<rect x="16" y="88" width="${barW}" height="10" rx="5" fill="${barColor}"/>` +
			(tickX === null
				? ""
				: `<rect class="tick" x="${tickX}" y="84" width="${TICK_W}" height="18" rx="1" fill="#FFFFFF" stroke="${background}" stroke-width="1"/>`) +
			text(72, 124, 16, textColor ?? DIM, detail),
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
