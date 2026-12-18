// Reads Anthropic's public status page (ADR 0008). This module is the only
// code that knows the page's address and the shape of its answer.

/** The status page's summary of every Claude service, in Atlassian Statuspage's format. */
export const STATUS_URL = "https://status.claude.com/api/v2/status.json";
/** The page a person reads, which a Service Health key opens when pressed. */
export const STATUS_PAGE_URL = "https://status.claude.com";
/** The longest a read may take before it's given up on. */
const FETCH_TIMEOUT_MS = 10 * 1000;

/**
 * The service status in a status page answer: `{ indicator, description }`,
 * where `indicator` is "none", "minor", "major" or "critical" and
 * `description` is the page's own words for it. Null when the text isn't such
 * an answer.
 */
export function parseServiceStatus(text) {
	let status;
	try {
		status = JSON.parse(text)?.status;
	} catch {
		return null;
	}
	if (typeof status?.indicator !== "string" || status.indicator === "") return null;
	return { indicator: status.indicator, description: typeof status.description === "string" ? status.description : "" };
}

/**
 * Gets the status page's answer as text. A plain GET of a public address: no
 * login, no cookies, nothing about you. Rejects on a network error, a timeout
 * or a response that isn't 2xx.
 */
export async function fetchServiceStatus() {
	const res = await fetch(STATUS_URL, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	if (!res.ok) throw new Error(`status page answered ${res.status}`);
	return res.text();
}
