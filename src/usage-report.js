// Reads the report Claude Code prints for a `/usage` prompt. This is the only
// code that knows the report's shape, which Anthropic labels experimental
// (ADR 0004).
/**
 * Reset times are rounded to this. They carry fractional seconds that differ
 * from row to row and read to read, and two readings of one usage window have
 * to compare equal.
 */
const RESET_ROUNDING_MS = 60 * 1000;

/** The report's `kind` for each usage limit that isn't tied to one model. */
const LIMIT_BY_KIND = { session: "fiveHour", weekly_all: "weekly" };

/**
 * Which usage limit a row of the report describes, or null if it's one this
 * plugin doesn't show. Rows are told apart by `kind`; the model name only
 * picks the Fable limit out of the model-specific weekly ones.
 */
function limitOf(row) {
	if (row?.kind === "weekly_scoped") {
		return String(row.scope?.model?.display_name ?? "").startsWith("Fable") ? "fable" : null;
	}
	return LIMIT_BY_KIND[row?.kind] ?? null;
}

/**
 * One row as usage left (a whole percent, 0 to 100) and when its usage window
 * resets (ms since epoch, or null when the report doesn't say). The report
 * gives percent used.
 */
function figure(row) {
	if (!Number.isFinite(row.percent)) return null;
	const left = Math.min(100, Math.max(0, Math.round(100 - row.percent)));
	const reset = Math.round(Date.parse(row.resets_at) / RESET_ROUNDING_MS) * RESET_ROUNDING_MS;
	return { left, resetsAt: Number.isNaN(reset) ? null : reset };
}

/**
 * Turns the output of `claude -p "/usage" --output-format stream-json` into
 * usage left for the 5-hour, weekly and Fable limits. A limit the report
 * doesn't list is null. Returns null when the output holds no list of limits
 * at all, which makes it a failed read.
 */
export function parseUsageReport(output) {
	const limits = String(output ?? "").split("\n").map(limitsIn).find(Array.isArray);
	if (!limits) return null;
	const report = { fiveHour: null, weekly: null, fable: null };
	for (const row of limits) {
		const limit = limitOf(row);
		if (limit) report[limit] = figure(row);
	}
	return report;
}

/** The list of limits one line of output carries, if it carries one. */
function limitsIn(line) {
	try {
		return JSON.parse(line)?.usage_report?.rate_limits?.limits;
	} catch {
		return undefined;
	}
}
