// Draws 144x144 SVG key faces for each metric.
const ORANGE = "#D97757";
const BG = "#1F1E1D";
const DIM = "#9B9893";
const TRACK = "#3A3836";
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
const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function text(x, y, size, fill, content, weight = 400) {
	return `<text x="${x}" y="${y}" text-anchor="middle" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${fill}">${esc(content)}</text>`;
}

function key(body) {
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="144" height="144" viewBox="0 0 144 144"><rect width="144" height="144" fill="${BG}"/>${body}</svg>`;
	return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Big value in the middle, a label above and a detail line below. */
function card(label, value, detail, valueColor = "#FFFFFF") {
	const size = value.length > 7 ? 28 : value.length > 5 ? 34 : 44;
	return key(
		text(72, 30, 17, ORANGE, label, 700) +
			text(72, 86, size, valueColor, value, 700) +
			text(72, 122, 17, DIM, detail),
	);
}

export function renderToday(stats) {
	const t = stats?.today;
	if (!t) return card("TODAY", "—", "no data", DIM);
	return card("TODAY", formatTokens(t.tokens), `${t.requests} req · ${formatTokens(t.output)} out`);
}

export function renderContext(stats) {
	const c = stats?.context;
	if (!c) return card("CONTEXT", "—", "no session", DIM);
	const color = c.percent >= 85 ? "#E5534B" : c.percent >= 60 ? "#E3B341" : "#57AB5A";
	const barW = Math.max(4, Math.round((112 * c.percent) / 100));
	const idle = c.idleMs > 10 * 60000 ? ` · idle` : "";
	return key(
		text(72, 28, 16, ORANGE, clip(c.project || "CONTEXT", 13), 700) +
			text(72, 74, 40, "#FFFFFF", `${c.percent}%`, 700) +
			`<rect x="16" y="88" width="112" height="10" rx="5" fill="${TRACK}"/>` +
			`<rect x="16" y="88" width="${barW}" height="10" rx="5" fill="${color}"/>` +
			text(72, 124, 16, DIM, `${formatTokens(c.used)}/${formatTokens(c.size)}${idle}`),
	);
}

export function renderWindow(stats) {
	const w = stats?.window;
	if (!w) return card("5H WINDOW", "idle", "no active window", DIM);
	return card("5H WINDOW", formatDuration(w.msLeft), `${formatTokens(w.tokens)} tok · ${w.requests} req`);
}
