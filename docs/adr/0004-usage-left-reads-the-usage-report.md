# Usage left comes from Claude Code's `/usage` report, not the status line

Usage left for the 5-hour, weekly and Fable limits is read from the structured report Claude Code returns for a `/usage` prompt in a background, non-interactive run. That report is the only place the Fable limit appears, so it had to be used for one limit, and using it for all three means one source, no setup, and figures that stay fresh when no Claude Code session is open. Anthropic labels the report experimental, and that risk is accepted knowingly.

The research behind this, including a live read on 2026-12-07 that returned all three limits in 2.3 seconds at no usage cost, is in [plan-usage-data-sources.md](../research/plan-usage-data-sources.md).

## Considered Options

- **The status line's `rate_limits` block, saved to a file by the user's status line script.** Rejected as the source, kept as the fallback. It is documented and supported, but it has no Fable limit, it only updates while an interactive session is open on this machine, and it needs the user to edit their own status line script. If the `/usage` report breaks or is withdrawn, this is where the 5-hour and weekly limits should come from.
- **Both sources: the status line for 5-hour and weekly, the `/usage` report for Fable.** Rejected: the two existing limits would survive a break in the experimental route, but at the price of setup, a second code path, and keys on the same deck showing figures taken at different moments.
- **Estimating from local transcripts**, as the 5-Hour Window key does. Rejected: usage limits are account-wide and their caps aren't published, so a local percentage would look authoritative and be wrong.
- **Calling the HTTP endpoint behind `/usage` directly.** Rejected: it is undocumented and would mean the plugin handling the user's login token itself.

## Consequences

- Every read starts a Claude Code process, so the plugin polls sparingly. The endpoint behind the report has a rate limit of its own that isn't documented.
- The report's shape can change without notice. The code that reads it should be the only code that knows its shape. When reads fail, a key never invents a figure: it marks the last real one as stale, and drops it once that figure's usage window has ended.
- Anthropic's Agent SDK terms restrict third-party products from offering claude.ai rate limits without approval. This is a personal tool; check with Anthropic before publishing it.
