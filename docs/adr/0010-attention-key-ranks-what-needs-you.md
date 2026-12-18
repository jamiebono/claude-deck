# The Attention key ranks what needs you, and remembers what you've seen

A key fits about three legible lines, so one key can't show everything the others do. The Attention key shows instead the single most urgent thing, in a fixed order: a session that needs you (oldest first), a live session past the smart zone (ADR 0001), a usage limit with usage left at 25% or less or ahead of pace, then an incident on the status page (ADR 0008). With none of those it sums up the live sessions and the 5-hour limit. `+N` counts everything else waiting, of any kind: the issue suggested counting only items as urgent as the one shown, but how much is behind it is the more useful number (#41).

It reads nothing itself. It ranks what the other keys already have: the Session Status board's slots (ADR 0006), the usage report (ADR 0004) and the status page reading, using the Service Health key's own rule for a stale read. So while one is on the deck, every read runs.

**Seen.** A press marks the shown item seen and shows the next. A session that needs you is marked seen on the Session Status board, so one press quiets it on both keys. A session past the smart zone or an incident stays seen until it goes away, so a later return is new again. A usage limit stays seen until its usage window resets: usage left only falls within a window, but a limit near the pace tick goes on and off pace from one read to the next, and forgetting it each time would bring it back and flash again. Going from ahead of pace to low is a new item. Each item has an ID that changes when the item does.

**Alert.** The key flashes when the most urgent item is one it hasn't known before (known items are remembered like seen ones) and is at least as urgent as the last update's most urgent item. Something new but less urgent only adds to `+N`, and pressing through to something already waiting doesn't flash. Nothing alerts for 30 seconds after the first Attention key appears, since the session list and the usage report (up to 30 seconds to read) arrive after the first update and were already there.

## Considered Options

- **Show everything, a page at a time, on a timer.** Rejected: a rotating key is hard to read at a glance, and you'd wait for the page you need.
- **Done sessions as items.** Rejected: a Done session waits on you but isn't blocked, and with several sessions open it would keep the key busy. Done sessions are counted in the summary.
- **Each source's own alert.** Rejected: one key would flash for every crossing on every key, including things it isn't showing.
- **Long press to approve a permission prompt.** Rejected: approving deliberately takes its own key and a one-second hold (ADR 0007).
- **Leave out the usage report** to avoid starting Claude Code for `/usage`. Rejected: running low is one of the things the key exists for, and the read keeps Usage Left's slower schedule.
