# The context window defaults to 1M because transcripts don't record it

Claude Code's transcripts almost never say which context window a session has. The model ID carries `[1m]` on only a handful of messages, yet on one machine 48 of 106 sessions went past 200k while their model ID had no `[1m]` (#2). So the Session Context key no longer guesses by default. Each key has a context window setting: **1M** (the default, also used when the key has no saved value), **200k**, or **Auto**. Usage above 200k always means 1M, whatever the setting says, because a session that has used more than 200k can't have a 200k context window. Only Auto reads the model ID: it shows 1M when the ID contains `[1m]` and 200k otherwise. That's the old guess, kept for anyone who wants to trust the transcript.

This affects only the context window view and the detail line. The smart zone colors and alert use an absolute token count and don't depend on the setting ([ADR 0001](0001-smart-zone-drives-context-warning.md)).

## Considered Options

- **Keep guessing 200k unless the transcript says otherwise.** Rejected: this was the bug. Most 1M sessions showed 4–5× their real percentage until they passed 200k.
- **A built-in context window per model** (for example, 200k for Haiku and 1M for everything else). Rejected: someone would have to keep the table up to date, and nobody could correct it when it went stale. Defaulting to 1M gets Haiku wrong, but Haiku is rarely used for main sessions.
- **One global setting.** Rejected: settings are already stored per key (the view setting works that way), and a global one would need its own save path.
