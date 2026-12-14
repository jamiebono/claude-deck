# Design: Session Status keys

Status: draft, not built. Terms follow [GLOSSARY.md](../../GLOSSARY.md); the transport decision is [ADR 0005](../adr/0005-session-status-comes-from-hooks.md).

## Problem

The Session Context key follows "the main conversation of whichever session spoke last" (`summarize` in `src/stats.js`). With two or three live sessions running side by side (say, one per worktree), it jumps to whichever session wrote to its transcript most recently, and nothing on the deck says which session is blocked on you. In parallel work the bottleneck is you: one session can wait on a permission prompt for twenty minutes while you watch another.

## What the user gets

A new action, **Session Status**. Put one on the deck for each slot you want (most people would use 2–4).

Each key shows the live session in its slot:

| Session status | Face | Alert |
| --- | --- | --- |
| **Working** | blue headline `working`, project folder, smart-zone bar | — |
| **Needs you** | red headline `needs you`, project folder, smart-zone bar | flashes once on entering |
| **Done** | green headline `done`, project folder, smart-zone bar, time since | flashes once on entering |
| **Done, seen** | same as Done, dimmed | — |
| empty slot | `—` / `no session`, grey | — |

The bottom line keeps the smart-zone colours from ADR 0001, so each slot also replaces "Session Context for whichever session spoke last" with "Session Context for this session". The Session Context key itself doesn't change.

**Pressing** a Session Status key refreshes every key, like the others, and marks a Done session as seen. Needs you can't be marked as seen: it stays red until the session moves on, because the only way to clear a blocker is to go and answer it.

**Settings** (Property Inspector):

- **Slot**: 1–8. Default: the lowest slot number no other Session Status key on the deck already has.
- **Context window**: same as Session Context (ADR 0003), for the bar's detail line.
- A line saying whether the hooks are installed, with an **Install hooks** button (see Setup).

## Hook events → session status

From the [hooks reference](https://code.claude.com/docs/en/hooks). Every event carries `session_id`, `cwd` and `transcript_path`.

| Event | Effect |
| --- | --- |
| `UserPromptSubmit` from a session the board doesn't know | session becomes live, takes a slot (`SessionStart` can't be an `http` hook; see Spike findings) |
| `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `SubagentStart` | Working |
| `PermissionRequest`, `Elicitation` | Needs you |
| `Notification` with `notification_type` `permission_prompt`, `elicitation_dialog`, `agent_needs_input` | Needs you (backup for the two above) |
| `PermissionDenied`, `ElicitationResult` | Working (the turn carries on) |
| `Stop`, `StopFailure`, `Interrupt` | Done |
| `SubagentStart` / `SubagentStop` | count of running subagents, for `+2 agents` |
| `SessionEnd` | session ends, slot frees |

`idle_prompt` notifications are ignored: the session is already Done.

## Behaviour, scenario by scenario

- **Three sessions start one after another.** They take slots 1, 2, 3.
- **The session in slot 1 ends (`/exit`, window closed with SessionEnd).** Slot 1 empties. Slots 2 and 3 stay where they are. The next new session takes slot 1.
- **`/clear` in slot 2.** Claude Code ends that session (`SessionEnd`, slot 2 empties) and starts a new one. At its first prompt the new one takes the lowest free slot, which is slot 2 again unless a lower one was free.
- **`claude --resume` of an ended session.** It's a live session again and takes the lowest free slot. It doesn't get its old slot back.
- **More live sessions than slots.** The board has a fixed number of slots (8, the highest a key can be set to). A session that finds them all taken waits, without a slot. When a slot frees, the oldest waiting session takes it before any newer session can. A slot with no key on the deck still holds its session, so a deck with keys for slots 1–3 shows only those.
- **A permission prompt.** `PermissionRequest` moves the session to Needs you and the key flashes. After you approve, it stays Needs you until the next hook event, `PostToolUse` once the tool finishes, so a long tool after approval shows Needs you a little too long. Accepted: it errs toward drawing your eye. If you deny, `PermissionDenied` moves it back to Working.
- **You press Esc mid-turn.** `Interrupt` makes it Done.
- **A subagent runs.** Subagents don't get slots. Their hook events carry the parent's `session_id` plus an `agent_id`, so they count toward their session, which stays Working while its turn hasn't finished. The face shows `+2 agents` from SubagentStart/SubagentStop.
- **A subagent hits a permission prompt.** Its session goes to Needs you, same as the main conversation.
- **The window is closed without SessionEnd (crash, killed terminal).** The session would hold its slot forever. A session with no hook event and no transcript write for 12 hours stops being live. Twelve hours covers a session left Done overnight and still frees the slot by the next day.
- **The plugin restarts (Stream Deck relaunch, plugin update).** Statuses live in memory and are gone. Until each session's next hook event, the board is seeded from transcripts: a session whose transcript was written in the last 12 hours is live, shown Done; its first hook event corrects it. Slots are re-assigned by session start time.
- **No hooks installed.** The board runs on transcripts alone: a session is Working if its transcript was written in the last 30 seconds, otherwise Done. Needs you never shows, and the key's settings say so with the Install hooks button. That's the fallback, not a mode anyone should stay in.

## Setup

Hooks live in the user's `~/.claude/settings.json` (or `$CLAUDE_CONFIG_DIR/settings.json`), which the plugin doesn't own. So the plugin never edits it silently:

- **Install hooks** in the Property Inspector merges the plugin's hook entries into the file and backs up the original next to it (`settings.json.claude-deck-backup`). It is idempotent: entries are recognised by the plugin's marker URL/command and replaced, never duplicated. Everything else in the file is left as written.
- **Remove hooks** takes them out again.
- The README documents the entries, for people who would rather paste them in themselves.

## Modules

Following [codebase-design](https://github.com/mattpocock/skills): one deep module holds the logic; everything around it is a thin adapter.

### `SessionBoard` (new, `src/session-board.js`): the deep module

All the status logic sits behind this interface. It's pure: no IO, no clock, no Stream Deck.

```js
const board = new SessionBoard({ slotCount: 8 });

board.record(event, now);        // one hook event: { hook_event_name, session_id, cwd, notification_type?, ... }
board.observe(sessions, now);    // per-session transcript activity: [{ sessionId, project, lastWriteAt, context }]
board.acknowledge(slot);         // the key for `slot` was pressed
const { slots, alerts } = board.snapshot(now);
// slots:  [{ slot, sessionId, project, status: "working"|"needs-you"|"done", seen, since, context }]
// alerts: slot numbers that entered Needs you or Done since the last snapshot
```

What it hides:

- The status transitions: which hook event moves a session to which status, and that hook events beat transcript guesses for the same session.
- Slot assignment: lowest free slot, sticky until the session ends, re-assignment by start time after a restart.
- Liveness: SessionEnd, and the 12-hour expiry.
- Alerts: comparing with the last snapshot, like ContextKey does (ADR 0002), so a restart doesn't flash every key.
- Folding subagents into their session.

Tests go through this interface only: feed recorded hook events and transcript summaries, assert on `snapshot`. The scenarios above are the test list.

### `HookListener` (new, `src/hook-listener.js`): adapter

A `node:http` server on `127.0.0.1` and a fixed port (ADR 0005). It parses each POST body and calls `board.record`, replies 200 straight away so the hook never waits, and runs only while a Session Status key is visible. It has one implementation, so no seam for swapping it is introduced; tests skip it and call `board.record` directly.

### `hook-settings` (new, `src/hook-settings.js`)

`withHooks(settings, entries)` and `withoutHooks(settings)`: pure functions from parsed settings to parsed settings. A thin IO wrapper reads, backs up and writes the file. The pure functions carry the tricky part (merging into whatever the user already has) and are tested on fixtures.

### `summarize` (changed, `src/stats.js`)

Keep `context` for the Session Context key. Add `sessions`: one entry per session seen in the lookback, with project, last write time and context tokens. That is what `board.observe` takes, and it gives each slot its own smart-zone bar.

### `SessionStatusKey` (new, `src/session-status-key.js`)

`face(slotView, settings)`: draws one slot from the snapshot, reusing `gauge` and the smart-zone colours from `context-key.js`. Rendering only; no state.

### `plugin.js` (changed)

Registers the Session Status action, starts the HookListener while at least one Session Status key is visible, and on each refresh calls `board.observe(stats.sessions)`, then `snapshot`, then draws and alerts. A hook event triggers a redraw straight away instead of waiting for the 15-second refresh.

## Out of scope

- Focusing the session's window on press. On Windows, terminal tabs and the desktop app make this unreliable.
- Showing sessions from other machines.
- Answering a permission prompt from the deck.

## Spike findings (Claude Code 2.1.346, Windows, 2026-12-14)

Headless `claude -p` runs with `--settings` pointing at a temporary file of `http` hooks, and a throwaway Node listener on `127.0.0.1:39271`.

- **Plain `http://127.0.0.1` works.** Events arrive as POSTs with a JSON body, `content-type: application/json`, in the order they happen.
- **`SessionStart` can't be an `http` hook.** Claude Code skips it ("HTTP hooks are not supported for SessionStart"); a `command` hook on it does fire. So a session becomes live at its first `UserPromptSubmit`, not at launch. A session you've opened but not typed into yet isn't on the deck. Accepted: it has nothing to report until then.
- **`SessionEnd` works as `http`**, with `reason` (`other` for a `-p` run ending).
- **Subagent events carry the parent's `session_id`**, plus `agent_id` and `agent_type`. `SubagentStart` and `SubagentStop` both fire, so `+2 agents` is doable.
- **`PermissionRequest` fires** when a tool needs approval, with `tool_name` and `tool_input`. In `-p` mode the request is refused automatically and the turn goes on to `Stop`; neither `PermissionDenied` nor `PostToolUseFailure` fired for that. What fires after an interactive approve or deny is still unverified.
- **Every event from `PreToolUse` on carries `model` and `context_window.context_window_size`** (1000000 here). The plugin could learn each session's context window from its hooks instead of guessing (ADR 0003), at least while hooks are installed.
- **A dead listener doesn't block the session.** Exit code 0, same output, about a second slower overall in one run. **But it isn't silent.** Each failed hook is written to the session's transcript as a `hook_non_blocking_error` (`connect ECONNREFUSED`), and a failed `SessionEnd` prints a line to stderr. In the interactive UI those records most likely show as hook error lines, one or more on every tool call while Stream Deck is closed. See ADR 0005.

- **Desktop app sessions run `~/.claude/settings.json` hooks**, and a running session picks up newly added hooks without a restart: the session doing the spike started posting its own `PreToolUse` events within seconds of the hooks being written. So Install hooks takes effect in sessions that are already open.
- **With the listener down, a desktop session records the failures but the model never sees them.** Each failed hook became a `hook_non_blocking_error` in the transcript, and nothing appeared in the tool result the model got back. The desktop app showed nothing either, not even with the step expanded.

## Still unverified

- Whether the interactive terminal CLI shows `hook_non_blocking_error` lines. The desktop app doesn't.
- The interactive sequence after a permission prompt is approved or denied.

## Open questions

- Should Done flash, or only Needs you? This draft flashes both, because "tell me when it finished" is half of what people want. A per-key setting can come later if it's noisy.
- The 12-hour expiry and the 30-second "Working" window in the fallback are guesses to tune.
