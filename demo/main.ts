import { baseKeymap, setBlockType } from "prosemirror-commands";
import { history, redo, undo } from "prosemirror-history";
import { keymap } from "prosemirror-keymap";
import { Schema } from "prosemirror-model";
import { EditorState, PluginKey, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { createSuggestionPlugin, type SuggestionRenderer } from "../src/index";

// Three triggers, each with a popup drawn in plain DOM: @ for people, [[ ]] for pages, / for blocks.

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*", parseDOM: [{ tag: "p" }], toDOM: () => ["p", 0] },
    heading: { group: "block", content: "inline*", parseDOM: [{ tag: "h2" }], toDOM: () => ["h2", 0] },
    quote: { group: "block", content: "inline*", parseDOM: [{ tag: "blockquote" }], toDOM: () => ["blockquote", 0] },
    text: { group: "inline" },
    mention: {
      group: "inline",
      inline: true,
      atom: true,
      attrs: { name: {} },
      toDOM: node => ["span", { class: "mention" }, `@${node.attrs.name}`],
    },
  },
  marks: {
    link: { parseDOM: [{ tag: "a" }], toDOM: () => ["a", { class: "wikilink" }, 0] },
  },
});

interface Person {
  name: string;
  role: string;
}
const PEOPLE: Person[] = [
  { name: "Ada Lovelace", role: "Research" },
  { name: "Grace Hopper", role: "Engineering" },
  { name: "Greta Garbo", role: "Design" },
  { name: "Alan Turing", role: "Research" },
  { name: "Margaret Hamilton", role: "Engineering" },
];
const PAGES = ["Roadmap 2027", "Launch checklist", "Release notes", "Design review", "Road trip ideas"];
interface Block {
  title: string;
  type: "heading" | "quote" | "paragraph";
}
const BLOCKS: Block[] = [
  { title: "Heading", type: "heading" },
  { title: "Quote", type: "quote" },
  { title: "Text", type: "paragraph" },
];

const matches = (text: string, query: string) => text.toLowerCase().includes(query.toLowerCase());

const mentions = createSuggestionPlugin<Person>({
  pluginKey: new PluginKey("mention"),
  char: ["@", "＠"],
  decorationClass: "query",
  // As if from a server: items may be a promise
  items: ({ query }) =>
    new Promise(resolve => setTimeout(() => resolve(PEOPLE.filter(person => matches(person.name, query))), 40)),
  onSelect: ({ view, item, range }) => {
    const tr = view.state.tr.replaceWith(range.from, range.to, schema.nodes.mention.create({ name: item.name }));
    view.dispatch(tr.insertText(" "));
  },
  render: popup(
    person => person.name,
    person => person.role
  ),
});

const pages = createSuggestionPlugin<string>({
  pluginKey: new PluginKey("page"),
  char: "[[",
  close: "]]",
  autoClose: true,
  allowSpaces: true,
  decorationClass: "query",
  items: ({ query }) => PAGES.filter(page => matches(page, query)),
  onSelect: ({ view, item, range }) => {
    const tr = view.state.tr.replaceWith(range.from, range.to, schema.text(item, [schema.marks.link.create()]));
    view.dispatch(tr.removeStoredMark(schema.marks.link).insertText(" "));
  },
  render: popup(page => page),
});

const blocks = createSuggestionPlugin<Block>({
  pluginKey: new PluginKey("block"),
  char: "/",
  decorationClass: "query",
  items: ({ query }) => BLOCKS.filter(block => matches(block.title, query)),
  onSelect: ({ view, item, range }) => {
    view.dispatch(view.state.tr.delete(range.from, range.to));
    setBlockType(schema.nodes[item.type]!)(view.state, view.dispatch);
  },
  render: popup(block => block.title),
});

/** A list under the query: arrow keys move, Enter or Tab picks, a click picks. */
function popup<T>(label: (item: T) => string, detail?: (item: T) => string): () => SuggestionRenderer<T> {
  return () => {
    const element = document.createElement("div");
    element.className = "popup";
    let items: T[] = [];
    let active = 0;
    let pick: (item: T) => void = () => {};

    const draw = () => {
      element.hidden = items.length === 0;
      element.replaceChildren(
        ...items.map((item, index) => {
          const row = document.createElement("div");
          row.className = index === active ? "item active" : "item";
          row.append(label(item));
          if (detail) {
            const small = document.createElement("small");
            small.textContent = detail(item);
            row.append(small);
          }
          row.addEventListener("mousedown", event => {
            event.preventDefault();
            pick(item);
          });
          return row;
        })
      );
    };
    const place = (rect: DOMRect | null) => {
      if (!rect) return;
      element.style.left = `${rect.left}px`;
      element.style.top = `${rect.bottom + 6}px`;
    };

    return {
      onStart: props => {
        document.body.append(element);
        items = props.items;
        active = 0;
        pick = props.command;
        draw();
        place(props.clientRect());
      },
      onUpdate: props => {
        items = props.items;
        active = Math.max(0, Math.min(active, items.length - 1));
        pick = props.command;
        draw();
        place(props.clientRect());
      },
      onKeyDown: ({ event }) => {
        if (items.length === 0) return false;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          active = (active + (event.key === "ArrowDown" ? 1 : items.length - 1)) % items.length;
          draw();
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          pick(items[active]!);
          return true;
        }
        return false;
      },
      onExit: () => element.remove(),
    };
  };
}

const doc = schema.node("doc", null, [
  schema.node("heading", null, [schema.text("Launch plan")]),
  schema.node("paragraph", null, [schema.text("Beta goes out on Friday.")]),
  schema.node("paragraph"),
]);

if (new URLSearchParams(location.search).has("record")) document.body.classList.add("record");

const view = new EditorView(document.querySelector("#editor")!, {
  state: EditorState.create({
    doc,
    // Suggestions come first, so Enter and the arrow keys reach an open popup
    plugins: [mentions, pages, blocks, history(), keymap({ "Mod-z": undo, "Shift-Mod-z": redo }), keymap(baseKeymap)],
  }),
});
view.dispatch(view.state.tr.setSelection(TextSelection.atEnd(view.state.doc)));
view.focus();
