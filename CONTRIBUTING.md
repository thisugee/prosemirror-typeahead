# Contributing

Thanks for helping. Bug reports with a way to reproduce them are the most useful thing you can send.

## Reporting a bug

[Open a bug report](https://github.com/thisugee/prosemirror-typeahead/issues/new?template=bug_report.yml) with:

- what you typed, key by key if it matters, and what happened
- your plugin options (`char`, `close`, `allowSpaces`, `findMatch`, …)
- your browser and, for Japanese, Chinese or Korean text, your input method

If you can, reproduce it in the demo (`pnpm demo`) and say which trigger.

## Setting up

You need Node 22 or later and pnpm 12 (`corepack enable` gives you the version in `package.json`).

```sh
pnpm install
pnpm demo        # http://localhost:3831, reloading as you change src/
pnpm test
pnpm typecheck
pnpm format
```

## Changing the plugin

- Tests run in jsdom (`src/plugin.test.ts`, `src/match.test.ts`). A bug fix comes with a test that fails without it.
- Key handling has to leave a composing input method alone. Test changes to it with a composition, as the existing tests do.
- The package has no runtime dependencies besides ProseMirror's own, as peer dependencies, and draws no UI.

## Pull requests

- Keep them focused on one change, with tests.
- Add a line under **Unreleased** in `CHANGELOG.md` for anything a user would notice.
- If you changed what the demo shows, `pnpm gif` records the README's GIF again (it needs Google Chrome and ffmpeg). Leave it alone otherwise.

By contributing, you agree that your contributions are licensed under the MIT license.
