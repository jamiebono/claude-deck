# Approvals come from a `PermissionRequest` http hook the plugin installs

Claude Code gives an outside process no way to answer a permission prompt in a session that is already running. A hook is the only way. So approving from the deck means the plugin installs one `PermissionRequest` hook of type `http` in the user's `~/.claude/settings.json`, pointing at a fixed port on `127.0.0.1`. The plugin listens there only while an Approve key is on the deck. This brings back the settings edit and the listening port that ADR 0006 dropped, but only for approvals. Session status still comes from `claude agents --json`.

A spike showed that the app keeps showing its own prompt while the hook waits, and whichever answers first wins ([research](../research/stream-deck-feature-ideas.md#4-spike-a-permissionrequest-http-hook-on-this-machine)). So the hook can wait up to 10 minutes without ever keeping you from the app. Claude Code doesn't tell the hook when you answer in the app. The plugin watches `claude agents --json` instead: once a session stops waiting on a permission prompt, the plugin drops that prompt from the deck and closes the hook's request with an empty reply.

## Considered Options

- **Stay read-only.** Rejected: a key that only shows Needs you still sends you to the app for every prompt. That context switch is what the deck should save.
- **Type keystrokes into the focused window.** Rejected: the target is usually the desktop app, not a terminal, and a keystroke can land in the wrong session.
- **A channel MCP server with permission relay.** Rejected for now: it only reaches sessions started with `--channels`, and custom channels need a development flag while the feature is a research preview.
- **`PreToolUse` instead of `PermissionRequest`.** Rejected: `PreToolUse` fires for tool calls that would never have prompted, including in auto mode, so the deck would ask you about calls Claude Code had already allowed.
- **The user edits `settings.json` by hand.** Rejected: easy to get wrong, and the plugin can't tell whether the hook is still there. Instead the plugin adds and removes only its own entry, from a button on the Approve key, backs up the file first, and warns on the key when the entry is missing.

## Consequences

- The hook answers immediately with no decision for questions such as AskUserQuestion and ExitPlanMode. When the plugin isn't listening (no Pending, Approve or Deny key visible), nothing holds the port, so the hook's request fails at once. Either way, the app's prompt then works as if the hook weren't there.
- When Stream Deck isn't running, the hook's request fails. ADR 0005 found that a failed http hook doesn't block the session, but leaves a `hook_non_blocking_error` in the transcript.
- A fixed port can be taken by another program. As in ADR 0005, the plugin reports that, in the Approve key's settings and later on the key itself, rather than picking another port, because the port is written into `settings.json`.
- The port is 47619. It sits below the range the OS hands out for outgoing connections (49152 and up on Windows), so a passing connection can't take it.
- `claude agents --json` is polled, so the first read after a prompt arrives may not show its session waiting yet. The plugin drops a held permission prompt once its session has been seen waiting and then stops. A prompt that was never seen waiting is dropped only once it is 5 seconds old.
- The deck offers only Approve once and Deny. It never writes an "always allow" rule. Approve needs a one-second hold, and approves only the prompt the Pending key showed when the hold began, so a brush against the key, or a prompt that changes under your finger, can't approve the wrong thing. Deny is a tap: a wrong deny costs Claude one retry, not a command run.
- An `ask` rule in the user's settings can override the hook's allow. When that happens, the app's prompt stays up.
- Hooks aren't part of `claude -p "/usage" --safe-mode`, so ADR 0004's reads are unaffected.
