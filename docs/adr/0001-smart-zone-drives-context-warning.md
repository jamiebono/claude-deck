# Smart zone, not context window percentage, drives the context warning

The Session Context key's color and alert follow how many tokens the session has used against the smart zone (a fixed 150k), not what percentage of the context window is used. A model's reasoning gets worse after a roughly absolute amount of context, whatever the context window's size. On a 1M context window, 150k is only 15%, so percentage-based colors stayed green long after a session had left the smart zone.

The key goes amber at 120k, which warns before the edge, and red at 150k. It flashes the Stream Deck alert once when it sees a session cross 150k (see [ADR 0002](0002-smart-zone-alert-compares-last-real-snapshot.md) for how a crossing is detected). This holds in both views. The context window view changes only the headline and bar, so a red bar at 15% is intentional, not a bug.

## Considered Options

- **Percentage thresholds that vary by context window size**, such as 75% on a 200k window and 15% on a 1M window. Rejected: this restates an absolute limit as a percentage and still depends on a context window size we often can't detect (#2).
- **Colors that follow the selected view**, using percentage colors in the context window view. Rejected: this brings back the original bug for anyone using that view.
- **A configurable threshold.** Deferred: 150k is a personal heuristic, there's no settings page for it yet, and it's a single constant to change.
