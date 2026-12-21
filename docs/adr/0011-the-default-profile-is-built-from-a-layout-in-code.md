# The default profile is built from a layout in code, and installs beside your own

The plugin ships a profile for the 15-key Stream Deck so a new install works without dragging keys around (#27). The manifest's `Profiles` entry names it; the Stream Deck app installs it with the plugin as a profile of its own, next to yours, and doesn't switch to it (`DontAutoSwitchWhenInstalled`). It isn't read-only, so you can change it like any profile.

**Layout.** It's for daily use, ranked from how often the slash commands are actually used rather than guessed. Session Status slots 1–5 fill the top row. The middle row has Attention (ADR 0010), the three most-used skills (`/ask-matt`, `/implement`, `/wayfinder`) and Pending. The bottom row has `/clear` in the left corner, the Gauges and Skills folders, then Deny and Approve, with Approve in the right corner, under Pending. Usage limits and the other gauges go in the Gauges folder, since Attention shows the 5-hour limit when nothing needs you and brings up any limit that runs low or ahead of pace.

**Keys that aren't the plugin's.** Slash commands are Stream Deck's built-in Text key, and Esc and Win+H dictation its Hotkey key, so you can change them without a release. (`/ask-matt` has since become the plugin's Ask Matt key, so a long press can ask `what next?`: ADR 0012.) A skill key types the command and a space and stops, so you add the issue number or question; `/clear` and `/compact` send Enter. Each carries its own icon in the profile, drawn like the plugin's keys: what kind of key it is (`SKILL`, `COMMAND`, `KEY`, `FOLDER`) on top, its name, and what it does. These type into whichever window has focus, unlike Approve and Deny, which reach the oldest held permission prompt whatever is in front.

**Built, not exported.** `src/profile.js` holds the layout as data and writes the file in the app's own format (ProfilesV3, as Export writes it), with IDs and timestamps fixed so the same layout gives the same bytes. `npm run profile` rebuilds it, and a test fails when the committed file no longer matches the layout or names a key the manifest doesn't declare.

## Considered Options

- **Export the profile from the Stream Deck app.** Rejected: a binary only the app can change, with nothing to review in a diff and nothing to stop it drifting from the keys.
- **The issue's first draft** (usage limits on the main page, Esc, `/compact`, `/clear` and `/code-review` in the bottom row). Rejected: it came before the Attention key, and the usage history shows `/compact` rarely used and `/code-review` not at all, while `/ask-matt` and `/implement` are used most after `/clear`.
- **One folder.** Rejected: a folder page holds 14 keys beside its back key, and the extras are 17.
- **Switch to the profile on install.** Rejected: installing a plugin shouldn't take over the deck you're using.
