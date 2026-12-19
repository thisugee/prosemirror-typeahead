import type { EditorState, PluginKey } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import type { ResolvedPos } from "prosemirror-model";

export interface SuggestionRange {
  from: number;
  to: number;
}

export interface SuggestionMatch {
  range: SuggestionRange;
  query: string;
  text: string;
}

export interface SuggestionTrigger {
  $position: ResolvedPos;
}

export interface SuggestionOptions<T> {
  /** A key of its own for each plugin, to read its state with (`getSuggestionState`). */
  pluginKey: PluginKey<SuggestionState>;
  /**
   * Text that triggers the suggestion, such as `"@"` or `"[["`. Pass several to
   * accept variants, such as `["@", "＠"]` for the full-width at sign that
   * Japanese and Chinese input methods type.
   */
  char: string | readonly string[];
  /** Closing sequence for bracket triggers, for example `"]]"` with `char: "[["` */
  close?: string;
  /**
   * With `close`, typing `char` also inserts `close` and puts the cursor between
   * them. Typing the closing sequence steps over it, and Backspace right after
   * `char` with nothing typed deletes both.
   */
  autoClose?: boolean;
  /** Allow spaces in the query */
  allowSpaces?: boolean;
  /** Decoration class to apply to the suggestion range */
  decorationClass?: string;
  /** Custom match finder - receives the trigger and returns a match or null */
  findMatch?: (trigger: SuggestionTrigger) => SuggestionMatch | null;
  /** Called before showing suggestions - return false to prevent */
  allow?: (props: { state: EditorState; range: SuggestionRange }) => boolean;
  /** Return false to keep the suggestion closed for this query, for example until it has two characters. Defaults to always showing. */
  shouldShow?: (props: { query: string; state: EditorState }) => boolean;
  /** Get suggestion items for the query (can be async) */
  items: (props: { query: string; state: EditorState }) => T[] | Promise<T[]>;
  /** Called when `items` throws or rejects. The suggestion shows no items. Defaults to `console.error`. */
  onError?: (error: unknown) => void;
  /** Handle item selection */
  onSelect: (props: { view: EditorView; item: T; range: SuggestionRange }) => void;
  /** Render the suggestion popup */
  render: () => SuggestionRenderer<T>;
}

export interface SuggestionRenderer<T> {
  onStart: (props: SuggestionRenderProps<T>) => void;
  onUpdate: (props: SuggestionRenderProps<T>) => void;
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
  onExit: () => void;
}

export interface SuggestionRenderProps<T> {
  /** The editor the suggestion belongs to, for example to call `exitSuggestion` on an outside click */
  view: EditorView;
  query: string;
  items: T[];
  range: SuggestionRange;
  clientRect: () => DOMRect | null;
  command: (item: T) => void;
}

export interface SuggestionState {
  active: boolean;
  range: SuggestionRange | null;
  query: string;
  text: string;
  /** Position of a trigger closed with Escape or `exitSuggestion`. It stays closed until the trigger is deleted. */
  dismissedAt: number | null;
}
