import { Schema } from "prosemirror-model";
import { EditorState, PluginKey, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSuggestionPlugin,
  exitSuggestion,
  getSuggestionState,
  isSuggestionActive,
  type SuggestionOptions,
  type SuggestionRenderProps,
} from "./index";

const schema = new Schema({
  nodes: {
    doc: { content: "paragraph+" },
    paragraph: { content: "text*", toDOM: () => ["p", 0] },
    text: {},
  },
});

const views: EditorView[] = [];

afterEach(() => {
  for (const view of views.splice(0)) view.destroy();
});

function flush() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

function createRenderer() {
  const calls = {
    start: [] as SuggestionRenderProps<string>[],
    update: [] as SuggestionRenderProps<string>[],
    exit: 0,
  };
  const onKeyDown = vi.fn(() => false);
  const render = () => ({
    onStart: (props: SuggestionRenderProps<string>) => calls.start.push(props),
    onUpdate: (props: SuggestionRenderProps<string>) => calls.update.push(props),
    onKeyDown,
    onExit: () => {
      calls.exit += 1;
    },
  });
  return { calls, onKeyDown, render };
}

function createView(options: Partial<SuggestionOptions<string>> = {}) {
  const pluginKey = new PluginKey("test-suggestion");
  const renderer = createRenderer();
  const onSelect = vi.fn<SuggestionOptions<string>["onSelect"]>();
  const plugin = createSuggestionPlugin<string>({
    pluginKey,
    char: "@",
    items: ({ query }) => ["ada", "alan", "grace"].filter(name => name.startsWith(query)),
    onSelect,
    render: renderer.render,
    ...options,
  });

  const state = EditorState.create({ schema, plugins: [plugin] });
  const view = new EditorView(document.createElement("div"), { state });
  views.push(view);

  const type = (text: string) => view.dispatch(view.state.tr.insertText(text));

  return { view, pluginKey, onSelect, type, ...renderer };
}

describe("autoClose", () => {
  function createBracketView(options: Partial<SuggestionOptions<string>> = {}) {
    const result = createView({ char: "[[", close: "]]", autoClose: true, allowSpaces: true, ...options });
    const typeKey = (text: string) => {
      for (const ch of text) {
        const { from, to } = result.view.state.selection;
        const handled = result.view.someProp("handleTextInput", f =>
          f(result.view, from, to, ch, () => result.view.state.tr)
        );
        if (!handled) result.view.dispatch(result.view.state.tr.insertText(ch, from, to));
      }
    };
    const backspace = () =>
      result.view.someProp("handleKeyDown", f => f(result.view, new KeyboardEvent("keydown", { key: "Backspace" })));
    return { ...result, typeKey, backspace };
  }

  it("closes the brackets and opens with the cursor between them", () => {
    const { view, pluginKey, typeKey } = createBracketView();

    typeKey("see [[");
    expect(view.state.doc.textContent).toBe("see [[]]");
    expect(view.state.selection.from).toBe(7);
    expect(getSuggestionState(view.state, pluginKey)).toMatchObject({
      active: true,
      query: "",
      range: { from: 5, to: 9 },
    });

    typeKey("ada");
    expect(view.state.doc.textContent).toBe("see [[ada]]");
    expect(getSuggestionState(view.state, pluginKey)).toMatchObject({ query: "ada", range: { from: 5, to: 12 } });
  });

  it("replaces the brackets on select", async () => {
    const { view, typeKey, calls, onSelect } = createBracketView();

    typeKey("[[ad");
    await flush();
    calls.start[0]!.command("ada");
    expect(onSelect).toHaveBeenCalledWith({ view, item: "ada", range: { from: 1, to: 7 } });
  });

  it("steps over closing brackets the user types", () => {
    const { view, pluginKey, typeKey } = createBracketView();

    typeKey("[[ada]");
    expect(view.state.doc.textContent).toBe("[[ada]]");
    expect(isSuggestionActive(view.state, pluginKey)).toBe(true);

    typeKey("]");
    expect(view.state.doc.textContent).toBe("[[ada]]");
    expect(view.state.selection.from).toBe(8);
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
  });

  it("deletes the empty pair on Backspace", () => {
    const { view, pluginKey, typeKey, backspace } = createBracketView();

    typeKey("a [[");
    backspace();
    expect(view.state.doc.textContent).toBe("a ");
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
  });

  it("leaves Backspace with a modifier to the editor", () => {
    const { view, typeKey } = createBracketView();

    typeKey("a [[");
    const event = new KeyboardEvent("keydown", { key: "Backspace", altKey: true });
    const handled = view.someProp("handleKeyDown", f => f(view, event));
    expect(handled).toBeFalsy();
    expect(view.state.doc.textContent).toBe("a [[]]");
  });

  it("does not close brackets where the suggestion is not allowed", () => {
    const { view, typeKey } = createBracketView({ allow: () => false });

    typeKey("[[");
    expect(view.state.doc.textContent).toBe("[[");
  });

  it("ignores an unclosed trigger left earlier in the text", () => {
    const { view, pluginKey, typeKey } = createBracketView();

    view.dispatch(view.state.tr.insertText("old [[ text "));
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
    typeKey("more");
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
  });

  it("does not close brackets mid-word", () => {
    const { view, typeKey } = createBracketView();

    typeKey("a[[");
    expect(view.state.doc.textContent).toBe("a[[");
  });
});

describe("createSuggestionPlugin", () => {
  it("starts, updates, and exits the renderer as the query changes", async () => {
    const { view, pluginKey, type, calls } = createView();

    type("@");
    await flush();
    expect(isSuggestionActive(view.state, pluginKey)).toBe(true);
    expect(calls.start).toHaveLength(1);
    expect(calls.start[0]!.items).toEqual(["ada", "alan", "grace"]);

    type("a");
    await flush();
    expect(calls.update.at(-1)!.query).toBe("a");
    expect(calls.update.at(-1)!.items).toEqual(["ada", "alan"]);

    type(" ");
    await flush();
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
    expect(calls.exit).toBe(1);
  });

  it("passes the current range to onSelect", async () => {
    const { view, type, calls, onSelect } = createView();

    type("@");
    await flush();
    type("gr");
    await flush();
    calls.start[0]!.command("grace");

    expect(onSelect).toHaveBeenCalledWith({ view, item: "grace", range: { from: 1, to: 4 } });
  });

  it("closes on Escape and forwards other keys to the renderer", async () => {
    const { view, pluginKey, type, calls, onKeyDown } = createView();

    type("@");
    await flush();

    view.someProp("handleKeyDown", f => f(view, new KeyboardEvent("keydown", { key: "ArrowDown" })));
    expect(onKeyDown).toHaveBeenCalledTimes(1);

    view.someProp("handleKeyDown", f => f(view, new KeyboardEvent("keydown", { key: "Escape" })));
    await flush();
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
    expect(calls.exit).toBe(1);
  });

  it("leaves keys alone during IME composition", async () => {
    const { view, type, onKeyDown } = createView();

    type("@");
    await flush();

    const event = new KeyboardEvent("keydown", { key: "Enter", isComposing: true });
    const handled = view.someProp("handleKeyDown", f => f(view, event));
    expect(handled).toBeFalsy();
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("stays closed after Escape until the trigger is typed again", async () => {
    const { view, pluginKey, type } = createView();
    const escape = () => view.someProp("handleKeyDown", f => f(view, new KeyboardEvent("keydown", { key: "Escape" })));

    type("hi @");
    await flush();
    escape();
    type("ad");
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);

    // Moving away and back does not reopen it
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 7)));
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);

    // Deleting the trigger and typing it again does
    view.dispatch(view.state.tr.delete(4, 7));
    type("@");
    expect(isSuggestionActive(view.state, pluginKey)).toBe(true);
  });

  it("opens a different trigger after one was dismissed", async () => {
    const { view, pluginKey, type } = createView();

    type("@a");
    exitSuggestion(view, pluginKey);
    type(" @b");
    expect(getSuggestionState(view.state, pluginKey)).toMatchObject({ active: true, query: "b" });
  });

  it("reports errors from items and shows no items", async () => {
    const onError = vi.fn();
    const rejecting = createView({ onError, items: () => Promise.reject(new Error("offline")) });
    rejecting.type("@");
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error("offline"));
    expect(rejecting.calls.start[0]!.items).toEqual([]);

    const throwing = createView({
      onError,
      items: () => {
        throw new Error("bad query");
      },
    });
    throwing.type("@");
    await flush();
    expect(onError).toHaveBeenCalledWith(new Error("bad query"));
    expect(throwing.calls.start[0]!.items).toEqual([]);
  });

  it("respects allow and shouldShow", async () => {
    const blocked = createView({ allow: () => false });
    blocked.type("@a");
    await flush();
    expect(isSuggestionActive(blocked.view.state, blocked.pluginKey)).toBe(false);

    const minLength = createView({ shouldShow: ({ query }) => query.length >= 2 });
    minLength.type("@a");
    expect(isSuggestionActive(minLength.view.state, minLength.pluginKey)).toBe(false);
    minLength.type("d");
    expect(isSuggestionActive(minLength.view.state, minLength.pluginKey)).toBe(true);
  });

  it("closes when the selection is not a collapsed cursor", async () => {
    const { view, pluginKey, type } = createView();

    type("@ad");
    await flush();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 3)));
    expect(isSuggestionActive(view.state, pluginKey)).toBe(false);
  });

  it("decorates the active range when decorationClass is set", async () => {
    const { view, type } = createView({ decorationClass: "suggestion" });

    type("@ad");
    await flush();
    expect(view.dom.querySelector(".suggestion")?.textContent).toBe("@ad");
  });

  it("exposes state and can be exited programmatically", async () => {
    const { view, pluginKey, type } = createView();

    type("@al");
    expect(getSuggestionState(view.state, pluginKey)).toMatchObject({ active: true, query: "al", text: "@al" });

    exitSuggestion(view, pluginKey);
    expect(getSuggestionState(view.state, pluginKey)?.active).toBe(false);
  });

  it("starts with the latest query when the query changes while the first items load", async () => {
    let resolveFirst: (items: string[]) => void = () => {};
    const order: string[] = [];
    const { type } = createView({
      items: ({ query }) =>
        query === "" ? new Promise<string[]>(resolve => (resolveFirst = resolve)) : Promise.resolve(["ada"]),
      render: () => ({
        onStart: props => order.push(`start:${props.query}`),
        onUpdate: props => order.push(`update:${props.query}`),
        onKeyDown: () => false,
        onExit: () => order.push("exit"),
      }),
    });

    type("@");
    type("a");
    await flush();
    resolveFirst(["all"]);
    await flush();

    expect(order).toEqual(["start:a"]);
  });

  it("does not send keys or onExit to a renderer that has not started", async () => {
    let resolveFirst: (items: string[]) => void = () => {};
    const { view, type, calls, onKeyDown } = createView({
      items: () => new Promise<string[]>(resolve => (resolveFirst = resolve)),
    });

    type("@");
    view.someProp("handleKeyDown", f => f(view, new KeyboardEvent("keydown", { key: "ArrowDown" })));
    expect(onKeyDown).not.toHaveBeenCalled();

    type(" ");
    resolveFirst(["ada"]);
    await flush();
    expect(calls.start).toHaveLength(0);
    expect(calls.exit).toBe(0);
  });

  it("ignores async results for a query that has been superseded", async () => {
    let resolveSlow: (items: string[]) => void = () => {};
    const { type, calls } = createView({
      items: ({ query }) =>
        query === "a" ? new Promise<string[]>(resolve => (resolveSlow = resolve)) : Promise.resolve(["ada"]),
    });

    type("@");
    await flush();
    type("a");
    type("d");
    await flush();
    resolveSlow(["stale"]);
    await flush();

    expect(calls.update.map(call => call.items)).not.toContainEqual(["stale"]);
    expect(calls.update.at(-1)).toMatchObject({ query: "ad", items: ["ada"] });
  });

  it("leaves the items alone on a transaction that doesn't change the suggestion", async () => {
    const items = vi.fn(() => ["ada"]);
    const { view, type, calls } = createView({ items });
    type("@a");
    await flush();
    const loads = items.mock.calls.length;
    const updates = calls.update.length;
    for (let i = 0; i < 3; i++) {
      view.dispatch(view.state.tr.setMeta("elsewhere", i));
      await flush();
    }
    expect(items.mock.calls.length).toBe(loads);
    expect(calls.update.length).toBe(updates);
  });

  it("gives each editor using one plugin its own popup", async () => {
    const pluginKey = new PluginKey("shared");
    const log: string[] = [];
    let opened = 0;
    const plugin = createSuggestionPlugin<string>({
      pluginKey,
      char: "@",
      items: () => ["ada"],
      onSelect: () => {},
      render: () => {
        const id = ++opened;
        return {
          onStart: () => log.push(`start ${id}`),
          onUpdate: () => log.push(`update ${id}`),
          onKeyDown: () => {
            log.push(`key ${id}`);
            return true;
          },
          onExit: () => log.push(`exit ${id}`),
        };
      },
    });
    const [first, second] = [0, 1].map(() => {
      const view = new EditorView(document.createElement("div"), {
        state: EditorState.create({ schema, plugins: [plugin] }),
      });
      views.push(view);
      return view;
    }) as [EditorView, EditorView];
    const arrowDown = (view: EditorView) =>
      view.someProp("handleKeyDown", f => f(view, new KeyboardEvent("keydown", { key: "ArrowDown" })));

    first.dispatch(first.state.tr.insertText("@"));
    await flush();
    second.dispatch(second.state.tr.insertText("@"));
    await flush();
    arrowDown(second);
    first.dispatch(first.state.tr.insertText(" "));
    await flush();
    arrowDown(second);

    expect(log).toEqual(["start 1", "start 2", "key 2", "exit 1", "key 2"]);
  });
});
