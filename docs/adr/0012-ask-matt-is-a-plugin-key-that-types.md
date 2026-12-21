# Ask Matt is a plugin key that types through the system

The default profile's `/ask-matt` key was Stream Deck's built-in Text key (ADR 0011), which does the same thing however long it's held. A long press should ask `what next?` and send it, while a tap still types the command and stops for your question. So Ask Matt is now one of the plugin's own keys. A tap types `/mattpocock-skills:ask-matt `; a hold of `HOLD_MS` (one second, with the same countdown as Approve and Session Status) types `/mattpocock-skills:ask-matt what next?` and presses Enter.

The plugin has no keyboard of its own, so it asks the system to type into whichever window has focus, as the Text key does: on Windows, `WScript.Shell`'s `SendKeys` through PowerShell, with the text passed in an environment variable so it is never quoted into a command line; on macOS, System Events through `osascript`, with the text as an argument.

## Considered Options

- **Stream Deck's Key Logic action** (7.0+: separate actions for press, double press and hold, each a Text key). Rejected for now: the profile is built in code (ADR 0011), and no exported profile showed how the app stores a Key Logic key, so the format would be a guess the app might refuse. It needs no plugin code, though, so it's worth revisiting once a real export is at hand.
- **Paste through the clipboard.** Rejected: it replaces whatever you had copied.
- **A Send Input–style native helper.** Rejected: a compiled binary per platform for what a built-in system tool already does.

## Consequences

- Each press starts PowerShell or `osascript`, so the text arrives about half a second after the press on Windows, rather than at once as with the Text key.
- On macOS, Stream Deck needs Accessibility access before the key can type. Untested, as is all of macOS (README).
- The key's text is fixed in code, so changing it takes a release, unlike the Text keys you can edit in the app.
- A tap now types when the key is let go, not when it's pressed, since only then is it known not to be a hold.
