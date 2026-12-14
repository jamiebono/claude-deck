// Reads Claude Code's list of live sessions, from `claude agents --json` (ADR 0006).

/**
 * The interactive sessions in `claude agents --json` output. Background
 * agents are left out: they can sit `blocked` for months. Throws when the
 * output isn't a list, so a failed read can't pass for "no sessions".
 */
export function parseAgents(stdout) {
	const list = JSON.parse(stdout);
	if (!Array.isArray(list)) throw new Error("claude agents --json didn't print a list");
	return list
		.filter((a) => a?.kind === "interactive" && typeof a.sessionId === "string")
		.map((a) => ({
			sessionId: a.sessionId,
			cwd: a.cwd ?? "",
			startedAt: a.startedAt ?? 0,
			status: a.status ?? "",
			title: a.name ?? "",
			waitingFor: a.waitingFor ?? null,
		}));
}
