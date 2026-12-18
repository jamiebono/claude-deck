# Contributing to Claude Deck

Thanks for helping. Bug reports, ideas and pull requests are all welcome.

## Reporting a bug or asking for a feature

Open a [GitHub issue](https://github.com/jamiebono/claude-deck/issues/new/choose) and pick a template. For a bug, include:

- Your OS, Stream Deck app version, Claude Deck version and Claude Code version (`claude --version`).
- Which key is wrong, what it shows, and what you expected.
- For Usage Left: the reason its settings give for the latest failed read, if there is one.
- Anything relevant from the plugin's log, in `com.jamiebono.claude-deck.sdPlugin/logs` inside Stream Deck's plugins folder (on Windows, `%APPDATA%\Elgato\StreamDeck\Plugins`). Remove anything private first; logs can contain project folder names.

## Making a change

For anything bigger than a small fix, open an issue first so we can agree on the approach before you write it.

1. Fork the repo and make a branch from `main`.
2. Set up as in [Develop](README.md#develop): Node 24+, `npm install`, then `npm run link` to load your copy into Stream Deck, and quit and reopen the Stream Deck app. Run `npm run link` again from another checkout to switch to it.
3. Make the change, with tests for any new behavior. The tests live in `test/` and run with `node --test`.
4. Run `npm run check`. It builds, runs the tests and validates the manifest, and CI runs the same thing on every pull request.
5. Open a pull request that says what changed and why, and links the issue.

### What reviews look for

- [CODING_STANDARDS.md](CODING_STANDARDS.md): the README stays true to what the keys do, and limits are named constants.
- The terms in [GLOSSARY.md](GLOSSARY.md), such as smart zone, usage left and usage window, are used as defined there.
- A decision that is hard to reverse or surprising gets a short ADR in [docs/adr](docs/adr).
- If a change alters how a key looks, run `npm run screenshots` and commit the updated images.

## Releasing

Maintainers only:

1. Bump `version` in `package.json`, then run `npm run profile`: the default profile records the plugin's version, and its test fails until it's rebuilt.
2. Run `npm run pack`, which writes `dist/Claude-Deck-<version>.streamDeckPlugin` with that version in its manifest.
3. Tag the commit `v<version>`, push the tag, and create a GitHub release with that file attached.

## License

By contributing, you agree that your contributions are licensed under the project's [MIT License](LICENSE).
