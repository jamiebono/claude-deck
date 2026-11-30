# Claude Deck

A small Stream Deck plugin that shows Claude Code usage at a glance. It reads Claude Code's local transcripts (`~/.claude/projects/**/*.jsonl`, or `$CLAUDE_CONFIG_DIR/projects`) and never calls the network.

| Key | Shows |
| --- | --- |
| **Today's Tokens** | Total tokens since local midnight (input + output + cache), with request and output-token counts |
| **Session Context** | How full the most recently active session's context window is, with its project folder and a green/amber/red bar |
| **5-Hour Window** | Time left and tokens used in the current 5-hour window |

The keys refresh every 15 seconds, and pressing any key refreshes them immediately.

The 5-hour window is an estimate, worked out the same way as `ccusage`: a window starts at the hour of its first message and lasts 5 hours. Anthropic's real plan-limit accounting isn't available locally. The context size is assumed to be 200k tokens, and switches to 1M once a session goes past 200k.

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
