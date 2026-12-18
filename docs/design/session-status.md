# Design: Session Status keys

Status: built on `feat/session-status-key`, tried on a real deck. Terms follow [GLOSSARY.md](../../GLOSSARY.md). Where the sessions come from is [ADR 0006](../adr/0006-session-status-comes-from-claude-agents.md), which replaced [ADR 0005](../adr/0005-session-status-comes-from-hooks.md).

## Problem

The Session Context key follows "the main conversation of whichever session spoke last" (`summarize` in `src/stats.js`). With two or three live sessions running side by side (say, one per worktree), it jumps to whichever session wrote to its transcript most recently, and nothing on the deck says which session is blocked on you. In parallel work the bottleneck is you: one session can wait on a permission prompt for twenty minutes while you watch another.

## What the user gets

A new action, **Session Status**. Put one on the deck for each slot you want (most people would use 2–4).

Each key shows the live session in its slot:

| Session status | Face | Alert |
| --- | --- | --- |
| **Working** | blue headline `working`, project folder, smart-zone bar | — |
| **Needs you** | red headline `needs you`; blinks, the whole face alternating solid red, until pressed | flashes once on entering |
| **Needs you, seen** | red headline, no longer blinking | — |
| **Done** | green headline `done`, time since | flashes once on entering |
| **Done, seen** | same as Done, dimmed | — |
| empty slot | `SLOT n`, `—`, `no session`, grey | — |

The bar and its colours are the smart zone from ADR 0001, for that session, so each slot is also a Session Context key for its own session. The bottom line shows the context used and, once the session has stopped, how long it has waited. The Session Context key itself doesn't change.

**Pressing** a Session Status key refreshes every key, like the others, and marks a Done or Needs you session as seen until its status next changes. A seen Done session dims. A seen Needs you session stops blinking but stays red: the blocker is still there, you've just said you know about it.

**Settings** (Property Inspector): **Slot**, 1–15. A new key, or one whose slot another key already shows, takes the lowest slot no other key shows.

## Where sessions come from

The plugin runs `claude agents --json` every 2 seconds while a Session Status key is visible (ADR 0006). It lists the live sessions, and only those. Background agents are left out.

| `status` | Session status |
| --- | --- |
| `busy` | Working |
| `waiting` (with `waitingFor`, e.g. `permission prompt`) | Needs you |

Needs you also has a kind, from `waitingFor`, which the key shows as its headline:

| `waitingFor` | Kind | Headline |
| --- | --- | --- |
| `permission prompt`, `sandbox request`, `worker request` | Permission prompt | `approve?` |
| `input needed`, `dialog open` | Question | `question` |
| missing, or any other value | none | `needs you` |

The kind is not a status: when it changes while a session stays Needs you, the key redraws but doesn't alert again, and a seen session stays seen.
| `idle` | Done |

A session in the list is live; one missing from it has ended. Transcripts add only each live session's context (the smart-zone bar); they never make a session live.

## Behaviour, scenario by scenario

- **Three sessions start one after another.** They take slots 1, 2, 3, in start order.
- **The session in slot 1 ends, however it ends** (`/exit`, terminal tab closed, crash). It's gone from the next listing, so slot 1 empties within 2 seconds. Slots 2 and 3 stay where they are. The next new session takes slot 1.
- **`/clear` in slot 2.** Claude Code starts a new session in place of the old one. The old one leaves slot 2 and the new one takes the lowest free slot, which is slot 2 again unless a lower one was free.
- **More live sessions than slots.** The board has 15 slots, the highest a key can be set to. A session that finds them all taken waits, without a slot. When a slot frees, the oldest waiting session takes it before any newer one can. A slot with no key on the deck still holds its session, so a deck with keys for slots 1–3 shows only those.
- **A permission prompt.** The listing says `waiting`; the key flashes and starts blinking. After you answer it says `busy` again.
- **Listing sessions fails** (Claude Code missing, a timeout). The keys keep the last sessions they knew; a failed read is never taken for "no sessions". The log says when listing starts and stops failing.
- **The plugin restarts.** The first listing rebuilds the board. Slots are given in start order, and nothing flashes, because alerts fire only when a session's status changes while the plugin is watching.

## Modules

Following [codebase-design](https://github.com/mattpocock/skills): one deep module holds the logic; everything around it is a thin adapter.

### `SessionBoard` (`src/session-board.js`): the deep module

Pure: no IO, no clock, no Stream Deck.

```js
const board = new SessionBoard({ slotCount: 15 });

board.track(agents, now);     // live sessions: [{ sessionId, cwd, startedAt, status }]
board.observe(sessions);      // transcript context: [{ sessionId, context }]
board.acknowledge(slot);      // the key for `slot` was pressed
const { slots, alerts } = board.snapshot(now);
// slots:  [{ slot, sessionId, project, status: "working"|"needs-you"|"done", seen, since, context }]
// alerts: slot numbers whose session entered Needs you or Done since the last snapshot
```

It hides the status mapping, slot assignment (lowest free, sticky, waiting sessions), liveness, alerts and seen. Tests go through this interface only; the scenarios above are the test list.

### `parseAgents` (`src/agents.js`) and `listAgents` (`src/claude.js`)

`listAgents()` runs `claude agents --json`, found the same way as the Usage Left read (ADR 0004). `parseAgents(stdout)` keeps the interactive sessions and throws on output that isn't a list.

### `summarize` (changed, `src/stats.js`)

Keeps `context` for the Session Context key and adds `sessions`: one entry per session in the lookback, with its project, start, last write and context. `board.observe` takes it.

### `sessionStatusFace` (`src/session-status-key.js`)

Draws one slot, reusing `gauge` and the smart-zone colours. With `blink` set it draws a Needs you session's lit frame. Rendering only; no state.

### `plugin.js` (changed)

Registers the Session Status action, polls while one of its keys is visible, feeds the board, and redraws and alerts after each poll and each 15-second refresh. A blink timer runs only while some slot is Needs you and unpressed.

## Out of scope, for now

- **Opening the session on press.** [code-command-center](https://github.com/ThomasAlbin/code-command-center) opens `claude://resume?session=<id>` to show a session in the Claude desktop app. That link isn't on Anthropic's public list, and it would need trying on Windows.
- Showing sessions from other machines.
- Answering a permission prompt from the deck.

## Findings

### `claude agents --json` (Claude Code 2.1.346, Windows, 2026-12-14)

Found through [code-command-center](https://github.com/ThomasAlbin/code-command-center), a Mac-only Stream Deck plugin (noncommercial license, so ideas only, no code).

- It lists live sessions only, as a JSON array, in about 0.7 seconds. It covers terminal and desktop-app sessions alike.
- Interactive sessions have `sessionId`, `pid`, `cwd`, `startedAt`, `name` (the session title) and `status`. In testing, `busy` while a turn ran, `idle` once it finished, and `waiting` with `waitingFor: "permission prompt"` while a permission prompt was open.
- A session killed mid-prompt (terminal tab closed) was gone from the next listing.
- It also lists background agents (`kind: "background"`, `state: "blocked"`), some months old. The plugin leaves them out.
- Not yet seen: the other `waitingFor` values (a question, an elicitation), and whether `status` ever lags the screen. The values the plugin maps (`input needed`, `dialog open`, `sandbox request`, `worker request`) come from Claude Code's agent view docs, not a live listing.

### Hooks, tried first (ADR 0005)

The first build used Claude Code's `http` hooks posted to a listener on `127.0.0.1`. A spike showed they work: desktop-app sessions run them, a dead listener doesn't block a session or show anything in the desktop app, and `PermissionRequest` gives Needs you. But on a real deck, two sessions whose terminal tabs were closed never sent `SessionEnd` and stayed on their keys, one blinking Needs you, with only a 12-hour expiry to clear them. Hooks also needed an edit to `~/.claude/settings.json` and a fixed port. `claude agents --json` needs neither and knows exactly which sessions are alive.

## Open questions

- Should Done flash, or only Needs you? Both flash for now.
- code-command-center starts pulsing only after 5 minutes of waiting, and shows a clock and what the session waits for. Worth trying if blinking straight away proves too much.
