---
status: superseded by ADR 0006
---

# Session status comes from Claude Code's HTTP hooks, posted to a localhost listener

Transcripts can't tell "Needs you" from "Working": a turn blocked on a permission prompt and a turn running a slow tool both end in a tool call with no result. Claude Code's hooks fire at exactly those moments, and its `http` hook type POSTs the event JSON to a URL with no shell involved. So the plugin listens on `http://127.0.0.1:<fixed port>` while a Session Status key is visible, and the user's `settings.json` carries `http` hooks pointing there. It means a listening port and an edit to a file the plugin doesn't own, in exchange for the one signal that makes the keys worth having. Transcripts stay as the fallback when no hooks are installed.

The README's "never calls the network" still holds: the listener binds to the loopback address only and never sends anything.

## Considered Options

- **Transcripts only.** Rejected: no reliable Needs you, which is the main point of the feature.
- **`command` hooks running `curl`.** Rejected: the command has to work in whatever shell Claude Code uses on each platform, and the `http` type does the same job natively.
- **`command` hooks running a Node script from the plugin folder.** Rejected: the native Claude Code install doesn't put Node on the PATH, and the plugin folder's path changes between installs.
- **`command` hooks appending to a status file the plugin watches.** Rejected: needs a shell command that appends stdin to a file portably, and a file that grows forever or needs rotating.

## Consequences

- A fixed port can be taken by something else. The listener reports that in the Property Inspector rather than picking another port, because the hooks in `settings.json` name the port.
- When the plugin isn't running (Stream Deck closed), every hook POST fails. The spike showed this doesn't block the session or change its result. It isn't silent, though: each failure is written to the transcript as a `hook_non_blocking_error`, and a failed `SessionEnd` prints to stderr. The desktop app shows none of this to the user or the model, and Stream Deck normally runs whenever you're logged in. What's left of the risk is the terminal CLI, which hasn't been checked. If the errors prove noisy there, the fallback is `command` hooks with `async: true` that swallow their own failures, at the cost of the shell portability this ADR avoided.
- `SessionStart` can't be an `http` hook, so a session first appears at its first prompt.
- A session started while the plugin wasn't running is unknown until its next hook event; the transcript fallback covers it meanwhile.
