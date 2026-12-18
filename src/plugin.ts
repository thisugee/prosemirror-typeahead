import { Plugin, type EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";
import type { ResolvedPos } from "prosemirror-model";
import { exitSuggestion, inactiveState } from "./helpers";
import { findSuggestionMatch, textAfterCursor, textBeforeCursor, triggers } from "./match";
import type {
  SuggestionMatch,
  SuggestionOptions,
  SuggestionRange,
  SuggestionRenderer,
  SuggestionRenderProps,
  SuggestionState,
  SuggestionTrigger,
} from "./types";

/**
 * Create a suggestion plugin for ProseMirror.
 */
export function createSuggestionPlugin<T>(options: SuggestionOptions<T>): Plugin {
  const {
    pluginKey,
    char,
    close,
    autoClose = false,
    allowSpaces = false,
    decorationClass,
    findMatch,
    allow,
    shouldShow,
    items: getItems,
    onError = console.error,
    onSelect,
    render,
  } = options;

  const autoCloseWith = autoClose && close ? close : null;

  function matchAt($position: ResolvedPos): SuggestionMatch | null {
    return findMatch
      ? findMatch({ $position })
      : findSuggestionMatch({ char, close, requireClose: autoCloseWith !== null, allowSpaces, $position });
  }

  /** Started with `onStart`. Receives keys, updates and `onExit`. */
  let renderer: SuggestionRenderer<T> | null = null;
  /** Created when the suggestion opens, until its first items load */
  let opening: SuggestionRenderer<T> | null = null;
  let currentItems: T[] = [];
  let pendingQuery: string | null = null;

  function getClientRect(view: EditorView, from: number, to: number): DOMRect | null {
    // Get the DOM coordinates of the suggestion range
    const start = view.coordsAtPos(from);
    const end = view.coordsAtPos(to);

    // Create a rect spanning the suggestion text
    return new DOMRect(start.left, start.top, end.right - start.left, end.bottom - start.top);
  }

  function createCommand(view: EditorView, range: SuggestionRange) {
    return (item: T) => {
      // Get the current plugin state to get the up-to-date range
      const pluginState = pluginKey.getState(view.state) as SuggestionState | undefined;
      const currentRange = pluginState?.range ?? range;
      onSelect({ view, item, range: currentRange });
    };
  }

  async function updateItems(query: string, state: EditorState) {
    pendingQuery = query;
    let result: T[];
    try {
      result = await getItems({ query, state });
    } catch (error) {
      onError(error);
      result = [];
    }
    // Only update if this is still the current query
    if (pendingQuery === query) {
      currentItems = result;
      pendingQuery = null;
    }
    return currentItems;
  }

  const plugin = new Plugin<SuggestionState>({
    key: pluginKey,

    state: {
      init(): SuggestionState {
        return inactiveState(null);
      },

      apply(tr: Transaction, prev: SuggestionState, _oldState: EditorState, newState: EditorState): SuggestionState {
        const meta = tr.getMeta(pluginKey);

        // Track a dismissed trigger until the trigger itself is deleted
        const mapTrigger = (pos: number | null) => {
          if (pos === null) return null;
          const mapped = tr.mapping.mapResult(pos);
          return mapped.deletedAfter ? null : mapped.pos;
        };
        const dismissedAt = mapTrigger(prev.dismissedAt);

        // Handle explicit exit
        if (meta?.exit) {
          return inactiveState(prev.range ? mapTrigger(prev.range.from) : dismissedAt);
        }

        // Only check for suggestions on selection changes or document changes
        if (!tr.docChanged && !tr.selectionSet) {
          return prev;
        }

        const close = () => (prev.active || dismissedAt !== prev.dismissedAt ? inactiveState(dismissedAt) : prev);

        const { selection } = newState;
        if (!(selection instanceof TextSelection) || !selection.empty) {
          return close();
        }

        // Find match at cursor position
        const $pos = selection.$from;
        const trigger: SuggestionTrigger = { $position: $pos };

        const match = matchAt(trigger.$position);

        if (!match || match.range.from === dismissedAt) {
          return close();
        }

        // Check if suggestion is allowed in this context
        if (allow && !allow({ state: newState, range: match.range })) {
          return close();
        }

        // Check if we should show (useful for minimum query length, etc.)
        if (shouldShow && !shouldShow({ query: match.query, state: newState })) {
          return close();
        }

        return {
          active: true,
          range: match.range,
          query: match.query,
          text: match.text,
          dismissedAt,
        };
      },
    },

    props: {
      decorations(state: EditorState) {
        const pluginState = pluginKey.getState(state) as SuggestionState | undefined;

        if (!pluginState?.active || !pluginState.range || !decorationClass) {
          return DecorationSet.empty;
        }

        const decoration = Decoration.inline(
          pluginState.range.from,
          pluginState.range.to,
          { class: decorationClass },
          { inclusiveStart: false, inclusiveEnd: true }
        );

        return DecorationSet.create(state.doc, [decoration]);
      },

      handleTextInput(view: EditorView, from: number, to: number, text: string) {
        if (!autoCloseWith || view.composing || from !== to) return false;

        const { state } = view;
        const $from = state.doc.resolve(from);
        if (!$from.parent.isTextblock) return false;

        // Step over closing characters that are already there
        const existing = matchAt($from);
        if (existing && existing.range.to > from && state.doc.textBetween(from, existing.range.to).startsWith(text)) {
          view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, from + text.length)));
          return true;
        }

        const typed = textBeforeCursor($from) + text;
        if (!triggers(char).some(trigger => typed.endsWith(trigger))) return false;
        if (textAfterCursor($from).startsWith(autoCloseWith)) return false;

        const tr = state.tr.insertText(text + autoCloseWith, from, to);
        tr.setSelection(TextSelection.create(tr.doc, from + text.length));

        // Only close the pair where the suggestion would actually open
        const match = matchAt(tr.selection.$from);
        if (!match || (allow && !allow({ state: state.apply(tr), range: match.range }))) return false;

        view.dispatch(tr);
        return true;
      },

      handleKeyDown(view: EditorView, event: KeyboardEvent) {
        // Keys during IME composition belong to the input method, for example
        // Enter confirming Japanese or Chinese text
        if (view.composing || event.isComposing || event.keyCode === 229) {
          return false;
        }

        const plainBackspace =
          event.key === "Backspace" && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey;
        if (autoCloseWith && plainBackspace && deleteEmptyPair(view, char, autoCloseWith)) {
          return true;
        }

        const pluginState = pluginKey.getState(view.state) as SuggestionState | undefined;

        if (!pluginState?.active) {
          return false;
        }

        // Escape closes the suggestion
        if (event.key === "Escape") {
          exitSuggestion(view, pluginKey);
          return true;
        }

        // Let the renderer handle arrow keys, enter, etc.
        if (renderer) {
          return renderer.onKeyDown({ event });
        }

        return false;
      },
    },

    view(view: EditorView) {
      let prevState = inactiveState(null);

      function close() {
        renderer?.onExit();
        renderer = null;
        opening = null;
        currentItems = [];
      }

      async function handleUpdate() {
        const currentState = pluginKey.getState(view.state) as SuggestionState | undefined;
        if (!currentState) return;

        const wasActive = prevState.active;
        // Record synchronously so overlapping updates don't each see "started"
        prevState = currentState;

        if (!currentState.active || !currentState.range) {
          if (wasActive) close();
          return;
        }

        if (!wasActive) opening = render();
        const session = renderer ?? opening;
        const items = await updateItems(currentState.query, view.state);
        // A newer query arrived, or the suggestion closed, while these items loaded
        if (prevState !== currentState || (renderer ?? opening) !== session || !session) return;

        const range = currentState.range;
        const props: SuggestionRenderProps<T> = {
          view,
          query: currentState.query,
          items,
          range,
          clientRect: () => getClientRect(view, range.from, range.to),
          command: createCommand(view, range),
        };

        if (renderer) {
          renderer.onUpdate(props);
        } else {
          // Only a started renderer receives keys, updates and onExit
          renderer = session;
          opening = null;
          renderer.onStart(props);
        }
      }

      // Initial check
      void handleUpdate();

      return {
        update() {
          void handleUpdate();
        },

        destroy() {
          close();
        },
      };
    },
  });

  return plugin;
}

/** Deletes the trigger and `close` around an empty query, as in `[[|]]`. */
function deleteEmptyPair(view: EditorView, char: string | readonly string[], close: string): boolean {
  const { selection } = view.state;
  if (!(selection instanceof TextSelection) || !selection.$cursor) return false;

  const $cursor = selection.$cursor;
  const before = textBeforeCursor($cursor);
  const trigger = triggers(char).find(trigger => before.endsWith(trigger));
  if (!trigger || !textAfterCursor($cursor).startsWith(close)) return false;

  view.dispatch(view.state.tr.delete($cursor.pos - trigger.length, $cursor.pos + close.length));
  return true;
}
