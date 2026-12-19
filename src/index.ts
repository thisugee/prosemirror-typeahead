/**
 * prosemirror-typeahead: trigger-character suggestions for ProseMirror.
 *
 * Finds the trigger and the query before the cursor, tracks their range, loads
 * the items for it and passes keys to the popup. The app draws the popup and
 * inserts what's picked, so it works with any UI framework.
 */

export { createSuggestionPlugin } from "./plugin";
export { findSuggestionMatch } from "./match";
export { exitSuggestion, getSuggestionState, isSuggestionActive } from "./helpers";
export type {
  SuggestionMatch,
  SuggestionOptions,
  SuggestionRange,
  SuggestionRenderer,
  SuggestionRenderProps,
  SuggestionState,
  SuggestionTrigger,
} from "./types";
