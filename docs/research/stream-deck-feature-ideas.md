# Stream Deck feature ideas for Claude Code

## 1. Question, date, method

**Question.** What do people want from, and what have they already built into, hardware control surfaces for Claude Code and similar coding agents? Which of those ideas would add the most to Claude Deck?

- **Date:** 2026-12-18
- **Method:** web search across GitHub, the Elgato Marketplace and its articles, Hacker News, blogs and dev.to, plus the official Claude Code docs at code.claude.com. Reddit refused automated fetches, so no Reddit threads are cited. Star counts are low across the board, so ideas are ranked by how many independent builders made the same thing, not by votes.

## 2. What Claude Code lets an outside process do

This decides what can be built at all.

| Want | Available? | How |
| - | - | - |
| See which sessions are running, and what each is waiting on | Yes, documented | `claude agents --json`: `status` (`busy`/`waiting`/`idle`), `waitingFor` (`permission prompt`, `input needed`, `sandbox request`, `worker request`, `dialog open`), `pid`, `sessionId`, `cwd`, `name` ([agent view](https://code.claude.com/docs/en/agent-view.md)) |
| Approve or deny a permission prompt | Only from inside the session | A `PermissionRequest` hook returns `allow`/`deny`. An `http` hook can wait for the plugin to answer ([hooks](https://code.claude.com/docs/en/hooks.md)). A channel MCP server can relay prompts, but only for sessions started with `--channels` (research preview, [channels reference](https://code.claude.com/docs/en/channels-reference.md)) |
| Send a prompt, interrupt, or change model or mode in a running session | Not documented | Only by typing keystrokes into the focused window |
| Open a new session in a folder with a prompt typed in | Yes, CLI only | `claude-cli://open?cwd=…&q=…`. The user still presses Enter ([deep links](https://code.claude.com/docs/en/deep-links.md)). No documented link focuses an existing desktop-app session |
| Cost, lines changed, commits, PRs, active time | Yes | Status line JSON ([status line](https://code.claude.com/docs/en/statusline.md)) or OpenTelemetry metrics ([monitoring](https://code.claude.com/docs/en/monitoring-usage.md)) |

## 3. Ideas, ranked by how often they appear

1. **Approve, Deny and Always-allow keys that light up only while a prompt is pending.** Eight or more independent builds, for example [agentsd](https://github.com/paultyng/agentsd), [phmatray/claude-deck](https://github.com/phmatray/claude-deck) and [claude-dj](https://whyjp.github.io/claude-dj/). Each holds a `PermissionRequest` HTTP hook open until a key is pressed, for 60 to 590 seconds depending on the build. Pitfalls are in [Nick Liu's write-up](https://nickboy-github-io.pages.dev/posts/permission-round-trip/):
   - Use `PermissionRequest`, not `PreToolUse`. `PreToolUse` also fires for calls that auto-accept mode would have allowed anyway.
   - `ask` rules in `settings.local.json` override the hook's `allow`.
   - When no deck is plugged in, answer `ask` straight away, so the prompt falls back to the terminal and doesn't wait out the timeout.
   - Holding the request open grew unreliable in long sessions.
2. **One key per session, coloured by state; pressing it focuses that session.** About seven builds, for example [JulienCr/streamdeck-claude](https://github.com/JulienCr/streamdeck-claude) and [AgentDeck](https://github.com/puritysb/AgentDeck) (314 stars). Common extras:
   - separate states for question, permission, plan approval, error and compacting
   - a permission-mode badge
   - a `+N` badge for background tasks
   - how long the session has been waiting

   The pain these solve is "tab-hunting": a session waiting for you looks the same as one that's thinking ([crystl.dev](https://crystl.dev/blog/tab-hunting-approval/)). In the [Codex Micro HN thread](https://news.ycombinator.com/item?id=48923079), the status lights were the most-praised feature.
3. **Attention Jump.** One key stays dark until any session needs you, then jumps to the most urgent one. Pager keys glow in that session's colour ([Clawdeck](https://github.com/ocgully/Clawdeck)).
4. **Usage display with an on-pace mark.** A tick on each bar shows how far through the usage window you are, so you can see when you're spending faster than the window allows. [kotyzap](https://github.com/kotyzap/Stream-Deck-Claude-Plugin) adds a forecast and turns the idle deck into a usage chart. phmatray projects when you'll hit the limit.
5. **Interrupt, Stop and Rewind** (Esc, Ctrl+C, Esc Esc). Built by agentsd, carlpayne and Elgato's shortcut profile.
6. **Model, effort and permission-mode controls, often on a dial** ([carlpayne/claude-deck](https://github.com/carlpayne/claude-deck), [gear-shift](https://github.com/jotraverso/stream-deck-claude-gear-shift), the official Codex plugin's "Power" dial). They work by typing keystrokes. gear-shift reads the live values back from the status line.
7. **Push-to-talk dictation.** The official Codex plugin, AgentDeck, linus-amg (`/voice`), and Elgato pitching its Pedal for this ([Elgato](https://www.elgato.com/explorer/products/stream-deck/foot-pedals-for-ai-prompting/)).
8. **Canned prompts, slash commands, skills and "continue".** [Elgato's profile](https://www.elgato.com/explorer/products/stream-deck/control-claude-with-stream-deck-for-faster-workflows/) has 57 slash commands. The Codex plugin has Steer and Run Skill.
9. **Launcher keys** that open a session in a chosen project ([hanbroz](https://github.com/hanbroz/stream-deck-claude), [Elidder](https://github.com/Elidder/Claude-Code-StreamDeck-Mirabox)).
10. **Small extras:**
    - a status.claude.com incident key
    - a peak/off-peak countdown
    - a "hooks still installed" health key
    - a subagent page
    - a haptic buzz on a Loupedeck when a session needs you ([kazziu](https://github.com/kazziu/loupedeck-claude-code))
    - hold a key for a spoken or summarised status ([emollick/codex-stream-deck](https://github.com/emollick/codex-stream-deck))

## 4. Spike: a `PermissionRequest` http hook on this machine

Run on 2026-12-18 with Claude Code 2.1.352 on Windows 11. A throwaway loopback listener was the hook's URL. It held each request for a set time, then replied, and logged each request and reply. The hook reached sessions through `--settings` (terminal) or a scratch folder's `.claude/settings.local.json` (desktop Code tab). The user's own `settings.json` was never touched.

| Check | Terminal | Desktop Code tab |
| - | - | - |
| Hook fires on a real permission prompt (Ask mode) | Yes | Yes |
| Hook fires in auto mode for a command auto mode allows | No: no prompt, no request | Not tried |
| The app shows its own prompt while the hook waits | Yes | Yes: an Allow/Deny card |
| Empty reply `{}` from the hook | The prompt stays up | Not tried |
| Late `allow` from the hook while the prompt shows | The prompt closes, the command runs, marked "Allowed by PermissionRequest hook" | Not tried |
| User answers in the app first | The answer applies at once. The hook's connection stays open until the hook's own reply, which changes nothing | Same |

What follows for the design:

- The deck and the app answer the same prompt independently, and the first answer wins. A long hold costs nothing, because the app's prompt is never blocked.
- Claude Code doesn't tell the hook when the prompt was answered in the app. The plugin has to learn that from `claude agents --json`, when the session stops waiting on a permission prompt.
- The hook's `session_id` equals `sessionId` in `claude agents --json`. That entry's `name` is the session's title, the desktop title included.

Checked later, on 2026-12-18 while building issue #25: the plugin's own listener held a Bash permission prompt from `claude -p --permission-mode default --settings <scratch file>`. Its `allow` reply ran the command.

Not verified:
- A late deck `allow` after the user pressed **No** in the app. First-answer-wins says it is ignored.
- What happens when the session ends while the hook waits.
- Whether a hook added to `settings.json` reaches sessions that were already running.

## 5. Gaps in the field

- Windows support is thin. Most builds are macOS only, because they focus windows or type keystrokes through AppleScript or the macOS accessibility API.
- Most approval builds edit hooks into `settings.json`. Claude Deck's ADR 0006 deliberately avoided that.
- Nobody has built for the Claude desktop app's Code tab. Builds target terminals (Warp, iTerm, Ghostty, Windows Terminal) or VS Code.
- HN sceptics have a point: "I stopped using my Stream Deck after a few days." Keys that only mirror what a window already shows don't last. Keys that save a context switch do.
