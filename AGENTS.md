# Agent instructions

prosemirror-typeahead is a ProseMirror plugin for trigger-character suggestions: `@` mentions, `#` tags, `[[` links and `/` commands. It finds the trigger and the query, tracks the range, loads items and handles the keys; the app draws the popup and decides what to insert. Published to npm as `prosemirror-typeahead`.

## Commands

```sh
pnpm install
pnpm test        # vitest in jsdom: src/*.test.ts
pnpm typecheck
pnpm build       # tsdown: dist/index.js (ESM) and dist/index.cjs, with types
pnpm format      # prettier
pnpm demo        # @ people, [[ pages and / blocks at http://localhost:3831
pnpm gif         # records assets/demo.gif from the demo (needs Chrome and ffmpeg)
```

Run `pnpm typecheck`, `pnpm test` and `pnpm format:check` before calling a change done.

## Layout

- `src/plugin.ts`: `createSuggestionPlugin`, the plugin state, key handling, auto-closing brackets and loading items.
- `src/match.ts`: `findSuggestionMatch`, finding a trigger and its query before the cursor.
- `src/helpers.ts`: `exitSuggestion`, `getSuggestionState`, `isSuggestionActive`.
- `src/types.ts`: the public types. `src/index.ts` is the public API.

## Rules

- **No UI.** The package draws nothing and imports no UI library. The demo's popup is the demo's own.
- **Dependencies are ProseMirror's own and nothing else**, as peer dependencies: `prosemirror-model`, `prosemirror-state` and `prosemirror-view`. Don't add runtime dependencies.
- **Input methods come first.** Keys pressed while composing Japanese, Chinese or Korean text belong to the input method, never to the popup. A change to key handling needs a test with composition.
- **Async is ordered.** A response for an old query never replaces a newer one, and a failed `items` call shows an empty list. Keep both tested.
- **Escape is final.** A suggestion closed with Escape stays closed until its trigger is deleted.
- **The public API is what `src/index.ts` exports.** Changing an option's meaning or a type is a breaking change. Keep the README's API section and `CHANGELOG.md` in step with it.

## Releasing

Add the version's notes to `CHANGELOG.md`, bump `version` in `package.json`, commit, and publish a GitHub release tagged `v<version>`. The release workflow publishes to npm with provenance.
