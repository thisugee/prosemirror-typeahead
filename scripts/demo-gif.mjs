// prosemirror-typeahead's README GIF: an @ mention picked with the arrow keys, a [[ ]] page link
// that closes its own brackets, and a / command that turns a line into a heading. Record with
// `pnpm gif`.

export default {
  url: "http://localhost:3831/?record",
  width: 720,
  height: 300,
  out: "assets/demo.gif",
  async play({ type, press, hold }) {
    await hold(0.5);
    await type("Ask @gr");
    await hold(0.5);
    await press("ArrowDown");
    await hold(0.35);
    await press("ArrowUp");
    await hold(0.35);
    await press("Enter");
    await hold(0.3);
    await type("to look over [[");
    await hold(0.6);
    await type("road");
    await hold(0.5);
    await press("Enter");
    await hold(0.5);
    await press("Enter");
    await type("/he");
    await hold(0.6);
    await press("Enter");
    await type("Next steps");
    await hold(2);
  },
};
