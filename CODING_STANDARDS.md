# Coding standards

Rules for reviewing a change. `npm run check` (build, tests, Stream Deck validation) covers what a tool can check; these are the judgement calls it can't.

## The README matches the keys

`README.md` describes what each key shows, what each setting does, and every threshold, default and assumption behind them. When a change alters any of that, the same change updates the README. Read the README's description of each key the diff touches and check that every sentence is still true, including the exact wording of rules such as "contains" or "ends in".

## Limits are named constants

A token count, threshold, duration or size that means something in the domain gets a named, commented constant (`SMART_ZONE`, `SMART_ZONE_WARNING`, `WINDOW_MS`) and is used through that name. Name it with the term from `GLOSSARY.md`.
