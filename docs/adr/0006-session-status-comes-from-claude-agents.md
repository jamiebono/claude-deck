# Session status comes from `claude agents --json`

The Session Status keys poll `claude agents --json` every 2 seconds while one is visible. It lists Claude Code's live sessions, terminal and desktop app alike, with a `status` of `busy`, `waiting` (on a permission prompt) or `idle`. A session missing from the list has ended. This replaces ADR 0005's hooks. Those gave the same statuses but never heard about a session whose terminal was closed, so dead sessions stayed on the deck. They also needed an edit to the user's `settings.json` and a listening port. Transcripts still supply each session's context, but never decide whether it's live.

## Considered Options

- **HTTP hooks to a localhost listener (ADR 0005).** Rejected after trying them on a real deck: no `SessionEnd` when a terminal tab is closed, so stale keys, including one blinking Needs you.
- **Hooks for instant updates, plus the list for liveness.** Rejected for now: a 2-second poll is fast enough to notice, and one source is simpler than two that can disagree.
- **Transcripts only.** Rejected: no Needs you, and no way to tell an ended session from an idle one.

## Consequences

- The plugin starts Claude Code every 2 seconds while a Session Status key is visible. Each start takes about 0.7 seconds on Windows.
- `claude agents` is meant for scripts ("for scripts; works without a terminal" in its help), but its output isn't documented. A Claude Code update could change it, as with ADR 0004's `/usage` report.
- A failed listing keeps the last known sessions rather than clearing the deck.
- The list's `name` is the session title (GLOSSARY.md), the same as the transcripts', and a `/rename` shows in it at once. So Session Status and Pending take each session's title from the list, and use the transcripts' only while the list gives none.
