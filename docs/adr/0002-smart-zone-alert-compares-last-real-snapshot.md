# The smart zone alert compares with the last real snapshot

The alert from ADR 0001 fires when a session goes from below 150k to 150k or above. Each snapshot is compared with the last snapshot that had context, not with the previous refresh. That way a refresh that finds no context can't hide a crossing: a session going 140k → no context → 170k still alerts. Sessions without an ID never alert, because there's no telling whether two of them are the same session. Both choices favour an accurate alert over the most literal reading of "previous snapshot" (#5).

The key's face still shows "no session" during a gap. Only the alert remembers the last real snapshot.

The last real snapshot is kept per session (ADR 0009). Each session's context is compared with that session's own last reading, so a session that crosses while another one replies in between still alerts, and the alert flashes only the keys showing that session.

## Considered Options

- **Compare with the previous refresh, whatever it held.** This is what issue #5 originally described. Rejected: one empty read in the middle of a session would quietly swallow the alert.
- **Treat sessions without an ID as one session.** Rejected: switching between two such sessions could fire a false alert.
