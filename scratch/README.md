# scratch

A place for manual testing: throwaway scripts, sample transcripts, hook payloads, screenshots. Git ignores everything here except this README, so nothing you put here gets committed.

Don't name a file `*.test.js`, `*-test.js`, `*_test.js` or `test-*.js`. `npm test` runs `node --test` with no paths, which finds those names anywhere in the repo, including here.

Automated tests belong in `test/` instead.
