import type { EditorState, PluginKey } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { SuggestionState } from "./types";

export function inactiveState(dismissedAt: number | null): SuggestionState {
  return { active: false, range: null, query: "", text: "", dismissedAt };
}

/**
 * Close the suggestion. Like Escape, it stays closed until its trigger is deleted
 * and typed again.
 */
export function exitSuggestion(view: EditorView, pluginKey: PluginKey): void {
  const tr = view.state.tr.setMeta(pluginKey, { exit: true });
  view.dispatch(tr);
}

/**
 * Check if a suggestion is currently active.
 */
export function isSuggestionActive(state: EditorState, pluginKey: PluginKey): boolean {
  const pluginState = pluginKey.getState(state) as SuggestionState | undefined;
  return Boolean(pluginState?.active);
}

/**
 * Get the current suggestion state.
 */
export function getSuggestionState(state: EditorState, pluginKey: PluginKey): SuggestionState | null {
  return (pluginKey.getState(state) as SuggestionState) ?? null;
}
