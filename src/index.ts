/**
 * prosemirror-typeahead: trigger-character suggestions for ProseMirror.
 *
 * Detects trigger characters, tracks query ranges, shows suggestion popups,
 * handles keyboard navigation, and inserts selected items. Rendering is left
 * to the caller, so it works with any UI framework.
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
