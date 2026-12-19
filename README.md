# prosemirror-typeahead

[![npm version](https://img.shields.io/npm/v/prosemirror-typeahead)](https://www.npmjs.com/package/prosemirror-typeahead)
[![size](https://img.shields.io/bundlephobia/minzip/prosemirror-typeahead)](https://bundlephobia.com/package/prosemirror-typeahead)
[![CI](https://github.com/thisugee/prosemirror-typeahead/actions/workflows/ci.yml/badge.svg)](https://github.com/thisugee/prosemirror-typeahead/actions/workflows/ci.yml)

Trigger-character suggestions for [ProseMirror]: `@` mentions, `#` tags, `[[` links, `/` commands.

The plugin finds the trigger and the query, keeps track of the range, loads your items, and handles Escape. You render the popup with whatever you like (plain DOM, React, Vue, Svelte) and decide what gets inserted.

![An @ mention picked with the arrow keys, a [[ page link that closes its own brackets, and a / command that turns a line into a heading](https://raw.githubusercontent.com/thisugee/prosemirror-typeahead/main/assets/demo.gif)

- Works with any UI library, or none. The only dependencies are ProseMirror's own `prosemirror-model`, `prosemirror-state` and `prosemirror-view`.
- Sync or async items. A slow response for an old query never overwrites a newer one, and a failed request shows an empty list instead of breaking the popup.
- Escape closes it for good: typing more of the same query does not reopen it.
- Works with Japanese, Chinese and Korean input. Keys pressed while composing text go to the input method, not to your popup. Triggers open right after text without spaces, and a plugin can accept the full-width `＠` alongside `@`.
- Bracket triggers like `[[` … `]]`, with optional auto-closing: typing `[[` adds `]]` and puts the cursor between them.
- Multi-character triggers and custom matching.

![What prosemirror-typeahead does: filtering as you type, auto-closing double brackets with the query between them, replacing the whole match on select, full-width ＠ from Japanese input, and queries that span bold text](https://raw.githubusercontent.com/thisugee/prosemirror-typeahead/main/assets/capabilities.png)

The package draws no UI: every popup above is the app's own. The [demo](./demo/main.ts) (`pnpm demo`) draws its popup in a few dozen lines of plain DOM, with `@` people that load asynchronously, `[[` pages and `/` blocks.

## Install

```sh
npm install prosemirror-typeahead
```

## Usage

```ts
import { EditorState, PluginKey } from "prosemirror-state";
import { createSuggestionPlugin } from "prosemirror-typeahead";

const mentionKey = new PluginKey("mention");

const mentions = createSuggestionPlugin<User>({
  pluginKey: mentionKey,
  char: "@",
  decorationClass: "mention-query",

  items: ({ query }) => searchUsers(query), // T[] or Promise<T[]>

  onSelect: ({ view, item, range }) => {
    const node = view.state.schema.nodes.mention.create({ id: item.id });
    view.dispatch(view.state.tr.replaceWith(range.from, range.to, node));
  },

  render: () => {
    let popup: MentionPopup;

    return {
      onStart: props => {
        popup = new MentionPopup(props.items, props.command);
        popup.positionAt(props.clientRect());
      },
      onUpdate: props => {
        popup.setItems(props.items);
        popup.positionAt(props.clientRect());
      },
      // Return true to stop ProseMirror from handling the key
      onKeyDown: ({ event }) => popup.handleKey(event),
      onExit: () => popup.destroy(),
    };
  },
});

const state = EditorState.create({ schema, plugins: [mentions] });
```

`MentionPopup` stands in for your own UI. Arrow keys, Enter and Tab are passed to `onKeyDown`. Escape is handled by the plugin and closes the suggestion until the user deletes the trigger and types it again.

## API

### `createSuggestionPlugin<T>(options)`

| Option            | Type                                         | Description                                                                                                                                                                                                                             |
| ----------------- | -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pluginKey`       | `PluginKey`                                  | Required. Use a separate key for each trigger.                                                                                                                                                                                          |
| `char`            | `string \| string[]`                         | Required. The trigger, one or more characters. Pass several to accept variants, such as `["@", "＠"]`. A trigger opens at the start of a line or after anything but an ASCII letter, digit or `_`, so email addresses don't trigger it. |
| `items`           | `({ query, state }) => T[] \| Promise<T[]>`  | Required. The items to show for a query.                                                                                                                                                                                                |
| `onSelect`        | `({ view, item, range }) => void`            | Required. Called by `props.command(item)`. `range` covers the trigger and the query.                                                                                                                                                    |
| `render`          | `() => SuggestionRenderer<T>`                | Required. Called each time a suggestion opens, to make its renderer. Build the popup in `onStart`: a suggestion closed before its first items load never starts.                                                                        |
| `close`           | `string`                                     | Closing sequence for bracket triggers, such as `"]]"`. The query is the text between `char` and `close`, and `range` covers both.                                                                                                       |
| `autoClose`       | `boolean`                                    | With `close`: typing `char` inserts `close` after the cursor, typing the closing characters steps over them, and Backspace on an empty pair deletes it. Defaults to `false`.                                                            |
| `allowSpaces`     | `boolean`                                    | Let the query contain spaces. Defaults to `false`.                                                                                                                                                                                      |
| `decorationClass` | `string`                                     | Class added to the trigger and query text while active.                                                                                                                                                                                 |
| `allow`           | `({ state, range }) => boolean`              | Return `false` to ignore a match, for example inside code blocks.                                                                                                                                                                       |
| `shouldShow`      | `({ query, state }) => boolean`              | Return `false` to keep the suggestion closed, for example until the query has two characters.                                                                                                                                           |
| `findMatch`       | `({ $position }) => SuggestionMatch \| null` | Replaces the default matcher.                                                                                                                                                                                                           |
| `onError`         | `(error) => void`                            | Called when `items` throws or rejects. The popup shows no items. Defaults to `console.error`.                                                                                                                                           |

### `SuggestionRenderer<T>`

| Method                 | Called when                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| `onStart(props)`       | A suggestion opens and its first items have loaded.                                                           |
| `onUpdate(props)`      | The query or range changes.                                                                                   |
| `onKeyDown({ event })` | A key is pressed after `onStart`, except Escape and keys during IME composition. Return `true` to consume it. |
| `onExit()`             | The suggestion closes or the view is destroyed, once `onStart` has run.                                       |

`props` contains `view`, `query`, `items`, `range`, `clientRect()` (a `DOMRect` for the query text, for positioning) and `command(item)`.

### Helpers

```ts
isSuggestionActive(state, pluginKey): boolean
getSuggestionState(state, pluginKey): SuggestionState | null
exitSuggestion(view, pluginKey): void // closes it like Escape does
findSuggestionMatch({ char, close, requireClose, allowSpaces, $position }): SuggestionMatch | null
```

Use `isSuggestionActive` in other keymaps so they leave Enter or Tab alone while a popup is open.

## Recipes

### Wiki links with `[[` … `]]`

```ts
createSuggestionPlugin<Page>({
  pluginKey: new PluginKey("wikilink"),
  char: "[[",
  close: "]]",
  autoClose: true,
  allowSpaces: true,
  items: ({ query }) => searchPages(query),
  // range covers `[[query]]`, so the brackets are replaced too
  onSelect: ({ view, item, range }) => {
    view.dispatch(view.state.tr.insertText(item.title, range.from, range.to));
  },
  render: () => pagePopup(),
});
```

Typing `[[` gives `[[|]]` with the popup open. Typing `]]` yourself steps over the inserted brackets and closes the popup, leaving `[[text]]` as plain text. Backspace on `[[|]]` removes all four characters.

### Custom matching

For anything the default matcher doesn't handle, pass `findMatch`. It receives the cursor position and returns the range, query and text, or `null`:

```ts
createSuggestionPlugin({
  pluginKey: new PluginKey("emoji"),
  char: ":",
  // Only open after two letters, as in `:sm`
  findMatch: ({ $position }) => {
    const text = $position.parent.textBetween(0, $position.parentOffset, undefined, "\ufffc");
    const match = /(?:^|\s)(:([a-z_]{2,}))$/.exec(text);
    if (!match) return null;
    return { range: { from: $position.pos - match[1].length, to: $position.pos }, query: match[2], text: match[1] };
  },
  // ...
});
```

### Japanese and Chinese input

Japanese and Chinese input methods type the full-width `＠` (U+FF20) instead of `@`. Accept both:

```ts
createSuggestionPlugin({
  pluginKey: new PluginKey("mention"),
  char: ["@", "＠"],
  // ...
});
```

Because these languages don't put spaces between words, the trigger also opens straight after other text, as in `会議で＠田中`.

### Positioning with Floating UI

```ts
import { computePosition, flip, offset, shift } from "@floating-ui/dom";

const reference = { getBoundingClientRect: () => props.clientRect() ?? new DOMRect() };
const { x, y } = await computePosition(reference, popupElement, {
  placement: "bottom-start",
  middleware: [offset(4), flip(), shift({ padding: 8 })],
});
Object.assign(popupElement.style, { left: `${x}px`, top: `${y}px` });
```

### Several triggers

Create one plugin per trigger, each with its own `PluginKey`. A plugin can serve several editors at once, each with its own popup:

```ts
plugins: [mentionPlugin, tagPlugin, slashCommandPlugin];
```

## Comparison

|                            | Framework       | Items                                   |
| -------------------------- | --------------- | --------------------------------------- |
| `prosemirror-typeahead`    | none            | loaded for you, sync or async           |
| `@tiptap/suggestion`       | Tiptap          | loaded for you, sync or async           |
| `prosemirror-suggest`      | none (Remirror) | yours to load, with a reason per change |
| `prosemirror-autocomplete` | none            | yours to load, from its events          |

`prosemirror-autocomplete` sends you events (open, arrow key, filter, enter, close) and leaves loading and tracking items to you. `prosemirror-suggest` is more configurable: it has an API for ignoring any number of matches and styling them, and it passes a reason with every change. This package follows Tiptap's smaller callback model: it loads the items for you, hands them to four render callbacks, and only remembers the one trigger you closed with Escape.

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md).

## License

MIT

[ProseMirror]: https://prosemirror.net
