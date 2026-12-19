import type { ResolvedPos } from "prosemirror-model";
import type { SuggestionMatch } from "./types";

/**
 * Default suggestion match algorithm.
 *
 * With `close`, the query is the text between `char` and `close` (for example
 * `[[query]]`) and the range covers both, so selecting an item replaces the
 * brackets too. The closing sequence is optional, so `[[query` still matches.
 *
 * A trigger matches at the start of the textblock or after anything but an ASCII
 * letter, digit or underscore. That keeps `name@example.com` from matching while
 * still allowing text without spaces, such as `会議で＠田中`.
 */
export function findSuggestionMatch(options: {
  char: string | readonly string[];
  close?: string;
  /** Only match when `close` follows the cursor */
  requireClose?: boolean;
  allowSpaces?: boolean;
  $position: ResolvedPos;
}): SuggestionMatch | null {
  const { char, close, requireClose = false, allowSpaces = false, $position } = options;

  // Text from the start of the textblock to the cursor, so queries that span
  // marks still match. Inline leaf nodes count as one character each.
  const text = textBeforeCursor($position);
  if (!text) return null;

  const triggerPattern = triggers(char).map(escapeRegExp).join("|");
  // Queries never run across inline nodes such as mentions or images
  const queryChar = allowSpaces ? `[^${LEAF_CHAR}]` : `[^\\s${LEAF_CHAR}]`;
  const excluded = close ? `${triggerPattern}|${escapeRegExp(close)}` : triggerPattern;
  const queryPattern = `(?:(?!${excluded})${queryChar})*`;
  const match = new RegExp(`(?:^|[^A-Za-z0-9_])((${triggerPattern})${queryPattern})$`).exec(text);
  let matchText = match?.[1];
  const trigger = match?.[2];
  if (!matchText || !trigger) return null;

  const from = $position.pos - matchText.length;
  let to = $position.pos;

  if (close) {
    const after = textAfterCursor($position);
    // The cursor may sit inside the closing sequence, as in `[[query]|]`
    for (let typed = close.length - 1; typed >= 0; typed -= 1) {
      const rest = close.slice(typed);
      if (matchText.endsWith(close.slice(0, typed)) && after.startsWith(rest)) {
        matchText = matchText.slice(0, matchText.length - typed);
        to += rest.length;
        return { range: { from, to }, query: matchText.slice(trigger.length), text: matchText + close };
      }
    }
    if (requireClose) return null;
  }

  return {
    range: { from, to },
    query: matchText.slice(trigger.length),
    text: matchText,
  };
}

/** Stands in for inline leaf nodes when reading text around the cursor */
const LEAF_CHAR = "\ufffc";

export function textBeforeCursor($position: ResolvedPos): string {
  return $position.parent.textBetween(0, $position.parentOffset, undefined, LEAF_CHAR);
}

export function textAfterCursor($position: ResolvedPos): string {
  return $position.parent.textBetween($position.parentOffset, $position.parent.content.size, undefined, LEAF_CHAR);
}

export function triggers(char: string | readonly string[]): readonly string[] {
  return typeof char === "string" ? [char] : char;
}

function escapeRegExp(text: string): string {
  return text.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&");
}
