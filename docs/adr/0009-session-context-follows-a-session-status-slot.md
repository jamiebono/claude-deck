# A Session Context key can follow a Session Status slot

By default a Session Context key follows whichever session most recently got a reply, so with several sessions open it jumps between them. Each key now has a **Follow** setting: **Latest reply** (the default, and what an unknown value means) or **Slot 1** to **Slot 15**. A slot key shows the live session on that Session Status slot (GLOSSARY.md). A session keeps its slot from when it appears until it ends or is hidden, so the pin never goes stale, and the key lines up with the Session Status key for the same slot (#11).

While the slot is empty, the key shows `no session`, labelled with the slot (`SLOT 3`), not some other session. When a live session holds the slot but the plugin hasn't seen a reply from it, it shows `no reply yet`. The key remembers each session's last reply, so a session idle for longer than the transcript reader looks back still shows it, marked idle. A key that follows a slot needs the live sessions, so the plugin reads `claude agents` (ADR 0006) while one is on the deck, even with no Session Status key, and the shared Hide idle sessions setting applies.

Because keys can now show different sessions, the smart zone alert works per session: each session is compared with its own last real snapshot (ADR 0002), and only the keys showing a session that crossed flash.

## Considered Options

- **Pin by project.** It survives new sessions, but still jumps between the sessions in that project, which is the problem the setting is meant to solve.
- **Pin a session picked by title.** It's exact, but a session ID changes with every new session, so the pin goes stale as soon as the session ends. Titles aren't unique, either.
- **When the slot is empty, fall back to the latest reply, or keep the last snapshot.** Rejected: either way a pinned key could show a session it isn't pinned to, or one that has ended, with nothing to say so.
