# Service Health reads the public status page itself

The Service Health key reads `https://status.claude.com/api/v2/status.json`, Anthropic's public status page in Atlassian Statuspage's format, with a plain GET from the plugin. It is the first key that calls the network itself. Every other key reads local files or asks Claude Code. The request carries no login, cookie or anything about the user, and the page is the same for everyone, so this is a small change to what the plugin does. The README says so in its opening paragraph.

A read on 2026-12-18 returned `{"page": {...}, "status": {"indicator": "none", "description": "All Systems Operational"}}`. It is saved as `test/fixtures/service-status.json`. Statuspage documents `indicator` as `none`, `minor`, `major` or `critical`.

## Considered Options

- **Ask Claude Code.** Rejected: Claude Code has no command that reports service status, and an API error in a session doesn't tell a local problem from an outage.
- **Read the page's components (`summary.json`) and show the worst one for Claude Code.** Rejected for now: the overall indicator answers the question the key is for ("is it me or is it them?"). The component names are Anthropic's to change, and one key can't show several of them.

## Consequences

- The plugin reads the page every 5 minutes while a Service Health key is visible, once when the first one appears, and on a press, at most once every 30 seconds. It never reads while no Service Health key is visible.
- `src/service-status.js` is the only code that knows the address and the answer's JSON shape. `src/health-key.js` knows what the documented indicators mean for the face. An indicator the page didn't use before shows amber under its own name, so a new value isn't mistaken for "no incident".
- After a failed read the key keeps the last status until it is 15 minutes old, then shows `no data`, so it never shows an old status once the plugin has found it can't reach the page. Until a read fails, an old status still shows, so a key coming back into view doesn't blank while its first read is on the way.
