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

/** One editor's popup: each view the plugin is used in has its own. */
interface ViewSession<T> {
  /** Started with `onStart`. Receives keys, updates and `onExit`. */
  renderer: SuggestionRenderer<T> | null;
  /** Created when the suggestion opens, until its first items load */
  opening: SuggestionRenderer<T> | null;
  items: T[];
  /** The query whose items are loading, until they arrive */
  pendingQuery: string | null;
}

/**
 * Create a suggestion plugin for ProseMirror. One plugin can serve several editors: each has its
 * own popup.
 */
export function createSuggestionPlugin<T>(options: SuggestionOptions<T>): Plugin<SuggestionState> {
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

  const sessions = new WeakMap<EditorView, ViewSession<T>>();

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
      const pluginState = pluginKey.getState(view.state);
      const currentRange = pluginState?.range ?? range;
      onSelect({ view, item, range: currentRange });
    };
  }

  async function updateItems(session: ViewSession<T>, query: string, state: EditorState) {
    session.pendingQuery = query;
    let result: T[];
    try {
      result = await getItems({ query, state });
    } catch (error) {
      onError(error);
      result = [];
    }
    // Only update if this is still the current query
    if (session.pendingQuery === query) {
      session.items = result;
      session.pendingQuery = null;
    }
    return session.items;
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
        const pluginState = pluginKey.getState(state);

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

        const pluginState = pluginKey.getState(view.state);

        if (!pluginState?.active) {
          return false;
        }

        // Escape closes the suggestion
        if (event.key === "Escape") {
          exitSuggestion(view, pluginKey);
          return true;
        }

        // Let this editor's renderer handle arrow keys, enter, etc.
        const renderer = sessions.get(view)?.renderer;
        return renderer ? renderer.onKeyDown({ event }) : false;
      },
    },

    view(view: EditorView) {
      const session: ViewSession<T> = { renderer: null, opening: null, items: [], pendingQuery: null };
      sessions.set(view, session);
      let prevState = inactiveState(null);

      function close() {
        session.renderer?.onExit();
        session.renderer = null;
        session.opening = null;
        session.items = [];
      }

      async function handleUpdate() {
        const currentState = pluginKey.getState(view.state);
        // A transaction that left the suggestion as it was changes nothing here
        if (!currentState || currentState === prevState) return;

        const wasActive = prevState.active;
        // Record synchronously so overlapping updates don't each see "started"
        prevState = currentState;

        if (!currentState.active || !currentState.range) {
          if (wasActive) close();
          return;
        }

        if (!wasActive) session.opening = render();
        const current = session.renderer ?? session.opening;
        const items = await updateItems(session, currentState.query, view.state);
        // A newer query arrived, or the suggestion closed, while these items loaded
        if (prevState !== currentState || (session.renderer ?? session.opening) !== current || !current) return;

        const range = currentState.range;
        const props: SuggestionRenderProps<T> = {
          view,
          query: currentState.query,
          items,
          range,
          clientRect: () => getClientRect(view, range.from, range.to),
          command: createCommand(view, range),
        };

        if (session.renderer) {
          session.renderer.onUpdate(props);
        } else {
          // Only a started renderer receives keys, updates and onExit
          session.renderer = current;
          session.opening = null;
          current.onStart(props);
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
          sessions.delete(view);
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
