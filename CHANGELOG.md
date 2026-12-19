# Changelog

## Unreleased

## 0.1.0

First release.

- `createSuggestionPlugin` finds a trigger and its query before the cursor, tracks the range, loads items (sync or async) and hands the popup to your renderer.
- Several triggers per plugin (`char` as a list), multi-character triggers, and custom matching (`findMatch`).
- Bracket triggers such as `[[` … `]]`, with optional auto-closing (`close`, `autoClose`).
- A response for an old query never replaces a newer one, and a failed `items` call shows an empty list (`onError`).
- Escape closes a suggestion until its trigger is deleted.
- One plugin can serve several editors, each with its own popup.
- Keys pressed while composing Japanese, Chinese or Korean text go to the input method, and triggers open right after text without spaces.
- `exitSuggestion`, `getSuggestionState`, `isSuggestionActive` and `findSuggestionMatch` helpers.
