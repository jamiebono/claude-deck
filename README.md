# Claude Deck

A small Stream Deck plugin that shows Claude Code usage at a glance. It reads Claude Code's local transcripts (`~/.claude/projects/**/*.jsonl`, or `$CLAUDE_CONFIG_DIR/projects`) and never calls the network.

| Key | Shows |
| --- | --- |
| **Today's Tokens** | Total tokens since local midnight (input + output + cache), with request and output-token counts |
| **Session Context** | How much of the smart zone the most recently active session has left (e.g. `38k left`, or `+22k` once past it), with its project folder, tokens used out of the context window, and a bar |
| **5-Hour Window** | Time left and tokens used in the current 5-hour window |

The keys refresh every 15 seconds, and pressing any key refreshes them immediately.

The **smart zone** is the first 150k tokens of a session's context, where the model still reasons well ([ADR 0001](docs/adr/0001-smart-zone-drives-context-warning.md)). The Session Context bar fills up to 150k and is green below 120k, amber from 120k, and red from 150k, whatever the context window's size. Past 150k the bar stays full and red. When the session crosses 150k, every Session Context key flashes the Stream Deck alert once. It flashes again only if the same session drops back under 150k (e.g. after `/compact`) and crosses again; starting the plugin, or switching to a session that's already past 150k, doesn't alert.

Each Session Context key has a **View** setting in its Property Inspector:

- **Smart zone** (default): the headline shows tokens left in the smart zone, or how far past it, and the bar fills up to 150k.
- **Context window**: the headline shows the percent of the context window used (e.g. `15%`), and the bar fills to that percent.

Colors follow the smart zone in both views, so 150k on a 1M context window shows `15%` in red. That's intentional. Each key keeps its own setting, so two keys can show different views side by side.

The 5-hour window is an estimate, worked out the same way as `ccusage`: a window starts at the hour of its first message and lasts 5 hours. Anthropic's real plan-limit accounting isn't available locally. The context window is assumed to be 200k tokens, and switches to 1M once a session goes past 200k.

## Develop

Requires Node 24+ and Stream Deck 7.1+.

```powershell
npm install
npm test           # unit tests for parsing, windows and rendering
npm run build      # bundles src/ into com.jamiebono.claude-deck.sdPlugin/bin/plugin.js
npm run link       # symlinks the plugin into Stream Deck (once)
npm run restart    # reloads the plugin after a rebuild
npm run validate   # checks the manifest
npm run icons      # re-renders the PNG plugin icon from icon.svg
```

A newly linked plugin appears only after the Stream Deck app is restarted.
