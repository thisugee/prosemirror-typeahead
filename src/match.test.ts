import { Schema } from "prosemirror-model";
import { describe, expect, it } from "vitest";
import { findSuggestionMatch } from "./match";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "text*", toDOM: () => ["p", 0] },
    text: {},
  },
  marks: {
    strong: { toDOM: () => ["strong", 0] },
  },
});

function resolveAtEndOf(text: string) {
  const doc = schema.node("doc", null, [schema.node("paragraph", null, text ? [schema.text(text)] : [])]);
  return doc.resolve(1 + text.length);
}

describe("findSuggestionMatch", () => {
  it("matches the trigger and query before the cursor", () => {
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("hi @ad") })).toEqual({
      range: { from: 4, to: 7 },
      query: "ad",
      text: "@ad",
    });
  });

  it("matches a bare trigger with an empty query", () => {
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("@") })?.query).toBe("");
  });

  it("does not match after an ASCII letter or digit, as in an email address", () => {
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("mail@ad") })).toBeNull();
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("2@ad") })).toBeNull();
  });

  it("matches after punctuation and text without spaces", () => {
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("(@ad") })?.query).toBe("ad");
    expect(findSuggestionMatch({ char: "@", $position: resolveAtEndOf("会議で@田中") })?.query).toBe("田中");
  });

  it("accepts any of several triggers, such as the full-width at sign", () => {
    const char = ["@", "＠"];
    expect(findSuggestionMatch({ char, $position: resolveAtEndOf("会議で＠田中") })).toEqual({
      range: { from: 4, to: 7 },
      query: "田中",
      text: "＠田中",
    });
    expect(findSuggestionMatch({ char, $position: resolveAtEndOf("hi @ad") })?.query).toBe("ad");
  });

  it("stops at whitespace unless spaces are allowed", () => {
    const $position = resolveAtEndOf("@ada love");
    expect(findSuggestionMatch({ char: "@", $position })).toBeNull();
    expect(findSuggestionMatch({ char: "@", allowSpaces: true, $position })?.query).toBe("ada love");
  });

  it("matches a query that spans marks", () => {
    const strong = schema.marks.strong!.create();
    const doc = schema.node("doc", null, [
      schema.node("paragraph", null, [schema.text("hi @a"), schema.text("d", [strong])]),
    ]);
    expect(findSuggestionMatch({ char: "@", $position: doc.resolve(7) })).toEqual({
      range: { from: 4, to: 7 },
      query: "ad",
      text: "@ad",
    });
  });

  it("matches a query between brackets and covers the closing sequence", () => {
    const $position = resolveAtEndOf("see [[ada lo");
    expect(findSuggestionMatch({ char: "[[", close: "]]", allowSpaces: true, $position })).toEqual({
      range: { from: 5, to: 13 },
      query: "ada lo",
      text: "[[ada lo",
    });

    const doc = schema.node("doc", null, [schema.node("paragraph", null, [schema.text("see [[ada]] end")])]);
    expect(findSuggestionMatch({ char: "[[", close: "]]", $position: doc.resolve(10) })).toEqual({
      range: { from: 5, to: 12 },
      query: "ada",
      text: "[[ada]]",
    });
    // Cursor inside the closing sequence
    expect(findSuggestionMatch({ char: "[[", close: "]]", $position: doc.resolve(11) })?.range).toEqual({
      from: 5,
      to: 12,
    });
    // Cursor after the closing sequence
    expect(findSuggestionMatch({ char: "[[", close: "]]", $position: doc.resolve(12) })).toBeNull();
  });

  it("can require the closing sequence", () => {
    const $position = resolveAtEndOf("see [[ada");
    expect(findSuggestionMatch({ char: "[[", close: "]]", requireClose: true, $position })).toBeNull();
  });

  it("does not run a query across inline nodes", () => {
    const leafSchema = new Schema({
      nodes: {
        doc: { content: "paragraph+" },
        paragraph: { content: "inline*" },
        mention: { inline: true, group: "inline", atom: true },
        text: { group: "inline" },
      },
    });
    const doc = leafSchema.node("doc", null, [
      leafSchema.node("paragraph", null, [
        leafSchema.text("@ada "),
        leafSchema.node("mention"),
        leafSchema.text(" more"),
      ]),
    ]);
    expect(
      findSuggestionMatch({ char: "@", allowSpaces: true, $position: doc.resolve(doc.content.size - 1) })
    ).toBeNull();
  });

  it("escapes triggers that are regex syntax", () => {
    expect(findSuggestionMatch({ char: "]", allowSpaces: true, $position: resolveAtEndOf("a ]b c") })?.query).toBe(
      "b c"
    );
  });
});
