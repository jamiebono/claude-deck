# Claude Deck

A small Stream Deck plugin that shows Claude Code usage at a glance. Three of its keys read Claude Code's local transcripts (`~/.claude/projects/**/*.jsonl`, or `$CLAUDE_CONFIG_DIR/projects`) and never call the network. Usage Left asks Claude Code for your plan's real figures, and Claude Code fetches those from Anthropic. Session Status asks Claude Code which sessions are running on this computer. Service Health is the one key that calls the network itself: it reads Anthropic's public status page, a public address that needs no login, and sends nothing about you. Pending, Approve and Deny answer Claude Code's permission prompts, listening for them on `127.0.0.1` only; see [Approvals](#approvals).

![The four keys: Today's Tokens, Session Context, 5-Hour Window and Usage Left](docs/images/keys.png)

| Key | Shows |
| --- | --- |
| **Today's Tokens** | Total tokens since local midnight (input + output + cache), with request and output-token counts |
| **Session Context** | How much of the smart zone the most recently active session, or the one on a Session Status slot you pick, has left (e.g. `38k left`, or `+22k` once past it), with its session title (or project folder), tokens used out of the context window, and a bar |
| **5-Hour Window** | Time left and tokens used in the current 5-hour window |
| **Usage Left** | How much of one usage limit your plan has left (e.g. `84%`), with a bar that drains, a tick marking pace, and the time the limit resets |
| **Session Status** | One running Claude Code session per key, by its session title: working, needs you (blinking, saying whether it's a permission prompt or a question) or done, with its own smart-zone bar. Hold a key to hide a session you're finished with |
| **Pending** | The oldest permission prompt waiting for an answer: session slot and title (or folder), tool, and what it would run, with `+N` when more are waiting. See [Approvals](#approvals) |
| **Approve** | Hold for a second to approve the pending prompt once. Its settings install the hook that lets the deck answer permission prompts |
| **Deny** | Tap to deny the pending prompt; Claude carries on |
| **Service Health** | Whether Anthropic's status page reports an incident on Claude: `OK`, or how serious the incident is, with its description |
| **Attention** | The one thing that most needs you: a session that needs you, a session past the smart zone, a usage limit running low or ahead of pace, or an incident. Otherwise a summary of your sessions and the 5-hour limit. Press to see the next thing. See [Attention](#attention) |
| **Ask Matt** | Tap to type `/mattpocock-skills:ask-matt ` and add your question; hold for a second to ask `what next?` and send it. See [The Claude Deck profile](#the-claude-deck-profile) |

The keys refresh every 15 seconds, and pressing any key but Approve or Deny refreshes them immediately. Usage Left gets its figures less often; see [Usage Left](#usage-left). Session Status checks every 2 seconds; see [Session Status](#session-status). While a Pending, Approve or Deny key is on the deck, the plugin also does that check, for [Approvals](#approvals), and those keys redraw as soon as a prompt arrives or goes. Service Health reads every 5 minutes; see [Service Health](#service-health).

## Install

You need:

- A Stream Deck and the Stream Deck app, version 7.1 or later.
- Claude Code, used on the same computer. The first three keys only read the transcripts it writes.
- For the Usage Left key: Claude Code from the native installer, logged in with a Claude subscription. See [Usage Left](#usage-left) for why.

Only Windows has been tested. The code is written for macOS too.

To install:

1. Download `Claude-Deck-<version>.streamDeckPlugin` from the [latest release](https://github.com/jamiebono/claude-deck/releases/latest).
2. Double-click the file. The Stream Deck app opens and asks to install Claude Deck.
3. On a 15-key Stream Deck, pick the **Claude Deck** profile from the profile list at the top of the Stream Deck app. See [The Claude Deck profile](#the-claude-deck-profile) below. Installing adds it beside your own profiles and doesn't switch to it or change them.
4. Or build your own: find the **Claude Deck** category in the list of actions on the right, and drag each key you want onto your deck.
5. Click a Claude Deck key on the canvas to see its settings below it.

To update, install the newer release's file the same way; your keys and their settings stay. To uninstall, open the Stream Deck app's **Preferences**, go to **Plugins**, select Claude Deck and remove it.

### The Claude Deck profile

![The Claude Deck profile: Session Status slots 1 to 5 on top; Attention, ask-matt, implement, wayfinder and Pending in the middle; /clear, the Gauges and Skills folders, Deny and Approve on the bottom](docs/images/profile.png)

The default profile is a layout for everyday use with Claude Code:

| Row | Keys |
| --- | --- |
| Top | [Session Status](#session-status) slots 1–5 |
| Middle | [Attention](#attention), Ask Matt, `/implement`, `/wayfinder`, [Pending](#approvals) |
| Bottom | `/clear`, **Gauges** folder, **Skills** folder, Deny, Approve |

- **Gauges:** Usage Left for the 5-hour, weekly and Fable limits, 5-Hour Window, Session Context and Service Health.
- **Skills:** `/retro`, `/grill-with-docs`, `/to-spec`, `/to-tickets`, `/implement-spec`, `/research`, `/triage`, `/handoff`, `/compact`, Esc and Win+H dictation.

The slash-command keys are Stream Deck's own **Text** keys, and Esc and dictation its **Hotkey** keys, so you can change them in the app. Each has an icon in the same style as the plugin's keys. A skill key types the command and a space and stops, so you can add the issue number or question; `/clear` and `/compact` press Enter too. They type into whichever window has focus, so click the Claude Code session first. Approve and Deny don't need that: they answer the oldest held permission prompt, whatever window is in front.

**Ask Matt** is the plugin's own key rather than a Text key, so it can tell a tap from a hold ([ADR 0012](docs/adr/0012-ask-matt-is-a-plugin-key-that-types.md)). A tap types `/mattpocock-skills:ask-matt ` and stops, like the other skill keys. Holding it for one second counts down on the face, then types `/mattpocock-skills:ask-matt what next?` and presses Enter, and the key shows a check; letting go early is a tap. It types into whichever window has focus too, about half a second after you press. The plugin types through the system: PowerShell's SendKeys on Windows, and System Events on macOS, where Stream Deck needs **Accessibility** access in System Settings > Privacy & Security. If typing fails, the key shows a warning.

The skill keys type `/mattpocock-skills:<name>`, from [Matt Pocock's skills](https://github.com/mattpocock/skills) plugin. Without it, change or remove them. The profile is for the 15-key Stream Deck; on other models, drag the keys on yourself.

**If a key shows nothing yet:** Today's Tokens (`no data`) and Session Context (`no session`) wait for Claude Code to write a transcript, so use Claude Code once; 5-Hour Window shows `idle` until a window starts. If Usage Left shows `no data`, click the key on the canvas: its settings say why the latest read failed.

## Session Context

![Session Context with 38k left (green), 19k left (amber), 22k past the smart zone (red), and the Context window view at 13%, each with its session title on top, one with a large one-line title, one session with no title showing its project, and a key following an empty slot 3](docs/images/session-context.png)

By default the key follows the session that most recently got a reply from Claude, in any project. Its **Follow** setting can pin it to a session instead; see below. Its top lines show that session's **session title**, so you can tell which session it is: the name you gave it with `/rename`, or else the one Claude Code generated. A name from `/rename` always wins over a generated one, and if there are several of a kind, the last in the transcript wins (in the newest transcript file, if a session has more than one). The title takes up to two lines and ends with `…` when it's longer than that. Two sessions with the same title look the same. A session with no title shows its project folder instead, as before.

The **smart zone** is the first 150k tokens of a session's context, where the model still reasons well ([ADR 0001](docs/adr/0001-smart-zone-drives-context-warning.md)). The Session Context bar fills up to 150k and is green below 120k, amber from 120k, and red from 150k, whatever the context window's size. Past 150k the bar stays full and red. When a session crosses 150k, each Session Context key showing that session flashes the Stream Deck alert once. It flashes again only if the same session drops back under 150k (e.g. after `/compact`) and crosses again; starting the plugin, or switching to a session that's already past 150k, doesn't alert. Each session is checked against its own last reading, so a session that crosses 150k while another one replies in between still alerts ([ADR 0002](docs/adr/0002-smart-zone-alert-compares-last-real-snapshot.md)).

Each Session Context key has a **Follow** setting in its Property Inspector ([ADR 0009](docs/adr/0009-session-context-follows-a-session-status-slot.md)):

- **Latest reply** (default): the session that most recently got a reply from Claude, in any project.
- **Slot 1** to **Slot 15**: the live session on that [Session Status](#session-status) slot. A session keeps its slot until it ends or is hidden, so the key stays on it however many other sessions reply. When the slot is empty, the key shows `SLOT 3` (for slot 3) and `no session`; when the plugin hasn't seen a reply from the session there since it started, it shows `no reply yet`. A session whose last reply is older than the transcripts the plugin reads (back to local midnight or 10 hours ago, whichever is earlier) keeps showing the last reply the plugin saw, marked `idle`. You don't need a Session Status key on the deck for this: the plugin reads the live sessions every 2 seconds while a key follows a slot, and the shared **Hide idle sessions** setting still frees the slots of sessions left Done.

Each Session Context key also has a **View** setting:

- **Smart zone** (default): the headline shows tokens left in the smart zone, or how far past it, and the bar fills up to 150k.
- **Context window**: the headline shows the percent of the context window used (e.g. `15%`), and the bar fills to that percent.

Colors follow the smart zone in both views, so 150k on a 1M context window shows `15%` in red. That's intentional. Each key keeps its own setting, so two keys can show different views side by side.

Each Session Context key also has a **Context window** setting, because Claude Code's transcripts rarely say which one a session has ([ADR 0003](docs/adr/0003-context-window-defaults-to-1m.md)):

- **1M** (default): the session is measured against 1M tokens.
- **200k**: the session is measured against 200k tokens.
- **Auto**: 200k, unless the model ID contains `[1m]`.

Two more settings shape the title. Larger text fits fewer characters, so it cuts long titles sooner:

- **Title size**: **Small** (about 17 characters a line), **Medium** (default, about 16) or **Large** (about 14).
- **Title lines**: **Two lines** (default) or **One line**.

Whatever the Context window setting, a session past 200k is measured against 1M. The setting changes only the percent and the `used/context window` line. The smart zone colors and alert don't depend on it.

## 5-Hour Window

The 5-hour window is an estimate, worked out the same way as `ccusage`: a window starts at the hour of its first message and lasts 5 hours. It needs no setup and counts only this machine's Claude Code. For Anthropic's own figures, use the Usage Left key; its reset time is the real one, and the two can disagree.

## Usage Left

![Usage Left keys for the 5-hour limit at 84% (green, on pace), the weekly limit at 22% (amber, ahead of pace), and the Fable limit at 7% (red, ahead of pace), each with a white pace tick on its bar](docs/images/usage-left.png)

Each Usage Left key shows the **usage left** on one of your Claude plan's usage limits: 100% is a fresh usage window and 0% means the limit has been reached. These are Anthropic's figures for your whole account, so they also count claude.ai and Claude Code on other machines. Each key has a **Limit** setting in its Property Inspector:

- **5-hour** (default): the limit Claude Code calls "current session".
- **Weekly**: the weekly limit across all models.
- **Fable**: the weekly limit that counts only the Fable model. The plugin takes it to be the report's model-specific weekly limit whose model name starts with `Fable`. On an account without one, the key shows `no Fable limit`.

Each key keeps its own setting, so three keys can show the three limits side by side.

The face has the limit's name (`5H LEFT`, `WEEK LEFT` or `FABLE LEFT`), the percent left, a bar filled to that percent, and when the limit resets: a countdown when that's under 24 hours away (`2h 14m`), otherwise a weekday and local time (`Thu 09:00`). The bar is green above 25% left, amber from 25% down, and red from 10% down, on all three limits. A thin white tick on the bar marks **pace**: how much of the usage window has passed. The bar drains from the right, so the tick sits at the share of the window still to come. Two hours into a 5-hour window, it sits at 60%. While the bar reaches past the tick you're on pace, using the limit no faster than the window allows. When the bar stops short of it, you're ahead of pace and will run out before the reset at this rate. The tick moves as time passes, between reads too. It adds no colour or alert of its own, and it isn't drawn when the report gives no reset time or the figure is stale.

At 0% the key shows `0%` in red with the reset time; it doesn't show whether extra usage (paid credits) is covering you.

When a limit goes from above 10% left to 10% or below, the keys showing that limit flash the Stream Deck alert once. They compare two readings of the same usage window, so starting the plugin with a limit already low doesn't alert, and neither does a new usage window, which just clears the color.

**Where the figures come from.** The plugin runs Claude Code in the background and reads its `/usage` report ([ADR 0004](docs/adr/0004-usage-left-reads-the-usage-report.md)):

```
claude -p "/usage" --output-format stream-json --verbose --safe-mode --no-session-persistence
```

A read takes about two seconds and uses none of your plan. It doesn't run your hooks, connect your MCP servers, or leave a session in `claude --resume`. The plugin looks for `claude` on the PATH, then in `~/.local/bin`. On Windows that means `claude.exe`, which the native installer provides; an npm install's `claude.cmd` isn't found. It needs Claude Code logged in with a Claude subscription; an API key has no usage limits to report. Anthropic labels the report experimental, so a Claude Code update can break this key.

**When it reads.** Every 5 minutes while at least one Usage Left or [Attention](#attention) key is on the deck, and as soon as the first one appears. Pressing a Usage Left key reads straight away. A press or a first key appearing never starts a read within 30 seconds of the previous one, whatever started that one; inside that time the keys redraw from the last figures. The plugin never runs two reads at once and never reads while no Usage Left or Attention key is visible.

**When a read fails.** The key keeps its last figure. Once that figure is more than 15 minutes old the headline and bar turn grey and the bottom line shows its age (`stale · 20m`). Once a figure's reset time has passed it is known to be wrong, so the key shows `—` and `no data` until a read brings a figure for the new usage window. That happens briefly after every reset, for up to 5 minutes or until you press the key. The key also shows `no data` before the first good read. The key's Property Inspector says why the latest read failed: Claude Code wasn't found, it didn't finish within 30 seconds or exited with an error, or its report had no usage limits in it.

That last one happens to a healthy setup. Claude Code now and then returns its report with the list of limits empty (nearly half of fresh reads when this was written), and gives the same answer to every read on the machine for the next minute. So after such a read the plugin reads again 65 seconds later instead of 5 minutes later, up to three times in a row, and the key keeps its last figure meanwhile. An API key login gets the same empty report every time, since it has no usage limits.

## Session Status

![Session Status keys: working, a permission prompt (approve?) in its lit and unlit blink frames, a question, done, an empty slot, and a key held to hide its session, each session with its title on top, one with no title showing its project](docs/images/session-status.png)

Each Session Status key shows one running Claude Code session, so you can run several side by side and see which one needs you. It has been tried with sessions in a terminal and in the Claude desktop app's Code tab. Chats in the Claude desktop app aren't shown.

| Headline | Means |
| --- | --- |
| `working` (blue) | The session is in the middle of a turn |
| `approve?` (red, blinking) | The session is waiting on a permission prompt: it wants to use a tool and needs allow or deny |
| `question` (red, blinking) | The session is waiting on your answer to a question, such as a multiple-choice question or an open dialog |
| `needs you` (red, blinking) | The session is waiting on you, and Claude Code didn't say for what |
| `done` (green) | The turn finished; the session is waiting for your next prompt |
| `—` / `no session` | No running session holds this key's slot |

The top lines show the session's **session title**, the same name Claude Code shows for it in its list of sessions (the one from `/rename`, or else the one it generated), so a `/rename` shows within 2 seconds. Until Claude Code has named the session, the key shows the title from its transcript, and failing that its project folder on one line. Like Session Context, each key has **Title size** (Small, Medium (default) or Large) and **Title lines** (Two lines (default) or One line) settings; a title too long for its lines ends with `…`. The bar and its colours are the session's own [smart zone](#session-context). The bottom line is the context used and, once the session has stopped, how long it has waited (`64k · 2m`).

**Slots.** Each key has a **Slot** setting, 1 to 15. A running session takes the lowest free slot when it starts and keeps it until it ends, so keys don't swap sessions while you look at them. When a session ends, its key empties and the next session to start takes it. A key you drag onto the deck takes the lowest slot no other Session Status key shows, so three keys become slots 1, 2 and 3. If more sessions run than you have keys, the extra ones wait for a free slot, oldest first.

**Hiding a session you're finished with.** Claude Code counts a session as running until you close or archive it, so a session you've left open in the desktop app keeps its key as `done`. To free the key, hide the session from the deck. Hiding never changes anything in Claude Code. There are two ways:

- **Hold the key for one second.** It counts down (`hold to hide`), then hides that key's session. Letting go sooner is an ordinary press.
- **Hide idle sessions**, a setting on any Session Status key: Never (the default), or after 15 minutes, 30 minutes, 1 hour or 2 hours. A `done` session that has waited longer than that hides itself. Sessions that are working or need you are never hidden. It's one setting for the whole plugin, because every Session Status key shares the same slots.

A hidden session frees its slot at once, for a session waiting for one. It comes back as soon as its status changes, for example when it starts working or needs you, in the lowest free slot. **To undo**, hold an **empty** Session Status key for one second (`hold to undo`). That brings back the session hidden most recently, and each hold brings back one more. A session brought back this way isn't hidden by Hide idle sessions again until its status next changes. Hidden sessions and the idle clock live only in the plugin, so restarting Stream Deck shows every session again and starts each idle clock afresh.

**Alerts.** A key flashes the Stream Deck alert once when its session moves to needs you or done. While a session needs you, its whole key blinks red. Pressing a key marks its session as seen until its status next changes: a done key dims, and a needs you key stops blinking but stays red. `approve?`, `question` and `needs you` are all the same status, needs you: if a session switches from one to another without getting going again, its key redraws but doesn't flash again, and pressing it still counts.

**Where it comes from.** While at least one Session Status key is on the deck, the plugin runs `claude agents --json` every 2 seconds ([ADR 0006](docs/adr/0006-session-status-comes-from-claude-agents.md)). That's Claude Code's list of the sessions running on this computer, with whether each is busy, waiting or idle, and what a waiting one is waiting for. It needs no setup and changes nothing in Claude Code's settings. The plugin finds `claude` the same way as for [Usage Left](#usage-left). Background agents (`claude agents` in agent view) aren't shown. If a check fails, the keys keep the sessions they last knew. The output of `claude agents --json` isn't documented, so a Claude Code update could break this key.

## Approvals

Three keys answer Claude Code's permission prompts from the deck ([ADR 0007](docs/adr/0007-approvals-come-from-a-permission-request-hook.md)). They need a hook in Claude Code's settings, which the Approve key's settings install.

![Approval keys: Pending showing a Bash prompt from slot 2's session "Ship the release" with two more waiting, Approve lit and counting down, Deny lit, then Pending with nothing waiting, and Approve warning that the hook isn't installed](docs/images/approvals.png)

| Key | Shows | Press |
| --- | --- | --- |
| **Pending** | The **pending prompt**, the oldest held one: its session's slot and session title on top (`2 · Fix the parser`), or its folder when the session has no title yet (`2 · claude-deck`), the tool as the headline, and what it would run or touch below. `+N` counts the others waiting. `—` when nothing is waiting | Refreshes the keys |
| **Approve** | `approve` in green while a prompt is pending, dimmed otherwise | Hold for one second. The face counts down; letting go early cancels. It approves, once, the prompt Pending showed when you pressed, and the key shows a check. If that prompt goes away during the hold, for example because you answered it in the app, the countdown stops, the key shows a warning, and nothing is sent |
| **Deny** | `deny` in red while a prompt is pending, dimmed otherwise | A tap denies the pending prompt |

The Pending key has the same **Title size** and **Title lines** settings as [Session Context](#session-context); the slot number counts toward the title's characters.

The Approve key warns instead: `no hook` when the hook isn't in `settings.json`, and `port?` when another program holds the port. Pending and Deny need the Approve key's hook too, but not the Approve key itself on the deck.

**What gets added to `settings.json`.** Open the Approve key's settings and press **Install**. The plugin copies your Claude Code user settings file (`~/.claude/settings.json`, or `$CLAUDE_CONFIG_DIR/settings.json`) to `settings.json.claude-deck.bak` next to it, then adds this one entry under `hooks`. If there's no settings file yet, it creates one, and there's nothing to back up:

```json
"PermissionRequest": [
  { "matcher": "*", "hooks": [{ "type": "http", "url": "http://127.0.0.1:47619/permission", "timeout": 600 }] }
]
```

Nothing else in the file changes, although the file is written back with two-space indentation. If the entry is already there, Install does nothing. If the file isn't valid JSON, neither button touches it, and the settings page says so. The settings page also says whether the entry is installed. Claude Code may only pick the hook up in sessions started after you install it.

**How to remove it.** Press **Remove** in the same place. It deletes only the plugin's hook, found by its URL, and leaves your own hooks as they are. To undo by hand, delete that entry, or restore `settings.json.claude-deck.bak` if you've changed nothing since.

**The listener.** While at least one Pending, Approve or Deny key is on the deck, the plugin listens on `127.0.0.1:47619`, the loopback address only, so nothing off this computer can reach it. It never sends anything anywhere. The port is fixed, because it's written into `settings.json`. If another program holds it, the settings page says the port is taken rather than the plugin picking another one. With none of them on the deck, nothing listens. The hook's request then fails, and the app's own prompt carries on as if the hook weren't there. Claude Code notes the failure in the session's transcript but doesn't stop.

**What it does with a permission prompt.** Claude Code still shows its own prompt, and whichever answers first, you in the app or the deck, wins. The plugin holds each permission prompt, oldest first, until one of these happens:

- the deck approves it once or denies it. A deny tells Claude `Denied from Stream Deck` and lets it carry on. The deck never writes an "always allow" rule.
- you answer it in the app. The plugin notices from `claude agents --json`, read every 2 seconds, when the session stops waiting on a permission prompt. That list can lag a prompt that has only just appeared, so a prompt it hasn't yet shown waiting is kept for its first 5 seconds.
- the session ends.
- Claude Code stops waiting on the hook.
- 590 seconds pass, just inside the hook's 600-second timeout.

In every case except approve and deny, the plugin's reply makes no decision, and only your answer in the app counts. Questions (AskUserQuestion, ExitPlanMode) get that reply at once, so you always answer them in the app. So does a request over 4 MB, such as a Write with a very large file in it. An `ask` rule in your own settings can still override the deck's approve. When it does, the app's prompt stays up.

## Service Health

![Service Health keys: OK (green), a minor incident (amber), a major incident (red), and no data](docs/images/service-health.png)

The Service Health key shows Anthropic's published **service status** for Claude, so you can tell a slow or failing session apart from an incident on Anthropic's side.

| Headline | Means |
| --- | --- |
| `OK` (green), `operational` | The status page reports no incident |
| `minor` (amber) | A minor incident |
| `major` (red) | A major incident |
| `critical` (red) | A critical incident |
| `—` / `no data` | No good read yet, or the latest read failed and the last good one is more than 15 minutes old |

During an incident the bottom line is the status page's own description, shortened to fit (`Partial System …`). If the page ever reports a level not listed here, the key shows it in amber under its own name.

When the status goes from no incident to any incident, every Service Health key flashes the Stream Deck alert once. It flashes again only after the status has gone back to no incident and a new incident starts. Starting the plugin during an incident doesn't alert.

Pressing the key opens [status.claude.com](https://status.claude.com) in your browser and reads the status again.

**Where it comes from.** The plugin reads `https://status.claude.com/api/v2/status.json` ([ADR 0008](docs/adr/0008-service-health-reads-the-public-status-page.md)). It's a public address that anyone can read without logging in, and the request sends no login, cookie or anything about you. Every other key, apart from [Attention](#attention), stays off the network.

**When it reads.** Every 5 minutes while at least one Service Health or [Attention](#attention) key is on the deck, and as soon as the first one appears. Pressing the key reads straight away, but never within 30 seconds of the previous read. The plugin never reads while no Service Health or Attention key is visible.

**When a read fails.** The key keeps its last status for up to 15 minutes after that status was read. After that it shows `—` and `no data` until a read works again. A key that comes back into view after a while shows its last status until its first read is in, unless that read fails.

## Attention

![Attention keys: a calm summary of one working and one done session with the 5-hour limit at 88%, a session waiting on a permission prompt in its lit blink frame with one more thing waiting, a session past the smart zone, the 5-hour limit low, and a major incident](docs/images/attention.png)

The Attention key shows the one thing that most needs you right now, so one key on your main page can stand in for the rest. Keep the detailed keys on another page or in a Stream Deck folder for when you want the breakdown ([ADR 0010](docs/adr/0010-attention-key-ranks-what-needs-you.md)). Most urgent first:

| Shows | When |
| --- | --- |
| The session's title, `approve?`, `question` or `needs you` in red, blinking, and its slot and wait (`2 · 3m`) | A live session needs you and you haven't pressed it. The oldest comes first |
| The session's title, how far past the smart zone (`+22k`) in red, and `4 · past zone` | A live session is at or past 150k |
| A usage limit's label (`5H LEFT`), its usage left, `low` or `ahead`, and when it resets | Its usage left is 25% or less (`low`), or it's [ahead of pace](#usage-left) (`ahead`). A stale read doesn't count |
| `SERVICE` and the incident, as on [Service Health](#service-health) | The status page reports an incident |
| Your live sessions by status (`2 working · 1 done`), the 5-hour limit's usage left with its pace tick, and when it resets | Nothing above. `OK` when there's no usage figure |

`+N` counts everything else waiting behind the one shown, of any kind, not only things as urgent as it. The session title follows the same **Title size** and **Title lines** settings as [Session Context](#session-context). Done sessions don't count as needing you; they're in the summary. Only sessions on a [Session Status](#session-status) slot count, so a hidden session, or one waiting for a slot, doesn't show here.

**Pressing** marks what the key shows as seen and moves to the next thing. On a session that needs you, that's the same as pressing its Session Status key: it stops blinking there too. A session past the smart zone stays seen until it drops back under 150k, and an incident until it ends; then either can come back. A usage limit stays seen until its usage window resets, however often it goes on and off pace in the meantime, unless it goes from `ahead` to `low`. With nothing to see, a press refreshes like any key.

**Alerts.** The key flashes the Stream Deck alert once when something it hasn't shown before becomes the most urgent thing, and it's at least as urgent as what was on top. Something new that's less urgent only adds to `+N`; pressing through to something already waiting, or a usage limit going back ahead of pace in the same usage window, doesn't flash. For 30 seconds after the first Attention key comes into view nothing flashes, because the sessions and usage figures arriving then were already there.

**What it reads.** Everything the other keys read, so while an Attention key is on the deck the plugin runs `claude agents --json` every 2 seconds, reads the transcripts every 15 seconds, reads usage left on [Usage Left's schedule](#usage-left) and the status page every 5 minutes, whether or not those keys are on the deck too.

## Develop

Requires Node 24+ and Stream Deck 7.1+.

```powershell
npm install
npm test           # unit tests for parsing, windows and rendering
npm run build      # bundles src/ into com.jamiebono.claude-deck.sdPlugin/bin/plugin.js
npm run link       # points Stream Deck at this checkout's plugin folder
npm run restart    # asks Stream Deck to restart the plugin; not reliable, see below
npm run validate   # checks the manifest
npm run icons      # re-renders the PNG plugin icon from icon.svg
npm run pack       # checks, then writes dist/Claude-Deck-<version>.streamDeckPlugin to share
npm run screenshots # re-renders the README's key images in docs/images
npm run profile    # rebuilds the default profile from src/profile.js
```

To check approvals by hand without Stream Deck, take every Pending, Approve and Deny key off the deck, install the hook, then run `node scripts/approval-harness.js`. It holds permission prompts like the plugin does. Type `a` or `d` and Enter to approve or deny the oldest one.

For a Claude Code cloud environment, set its setup script to `bash scripts/cloud-setup.sh`. It installs Node 24 if needed, runs `npm ci` and builds. The environment needs network access to `registry.npmjs.org`, plus `deb.nodesource.com` if its Node is older than 24, and no secrets. Cloud environments run Linux, where Stream Deck can't run, so use them for code, tests and docs.

Stream Deck runs the plugin from one linked folder at a time. `npm run link` links the checkout you run it in, and switches the link if another checkout or worktree held it. To load a new build, a newly linked folder, or a changed manifest (such as a new action), quit and reopen the Stream Deck app. `npm run restart` reports success but has been seen to leave the old plugin running.

## Contributing

Bug reports, ideas and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE) © 2026 Jamie Bono

Claude Deck is an independent project. It is not made, endorsed or supported by Anthropic or Elgato. Claude and Claude Code are trademarks of Anthropic, and Stream Deck is a trademark of Elgato.
