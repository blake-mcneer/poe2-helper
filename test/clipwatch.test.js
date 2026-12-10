import { test } from "node:test";
import assert from "node:assert/strict";
import { createClipboardWatcher } from "../src/clipwatch.js";

const ITEM = "Item Class: Rings\nRarity: Rare\nDoom Loop\nGold Ring\n--------\nItem Level: 70\n";

test("clipboard watcher survives non-text and failing reads", () => {
  // What the clipboard returns on each read: the first is the starting value.
  const values = ["", undefined, null, { image: true }, 42, "THROW", ITEM, ITEM, "plain text", ITEM];
  let i = 0;
  const read = () => {
    const v = values[Math.min(i++, values.length - 1)];
    if (v === "THROW") throw new Error("clipboard busy");
    return v;
  };
  const items = [];
  const errors = [];
  const w = createClipboardWatcher(read, (t) => items.push(t), { intervalMs: 60_000, onError: (e) => errors.push(e.message) });
  for (let n = 0; n < values.length - 1; n++) assert.doesNotThrow(() => w.tick());
  w.stop();
  assert.equal(items.length, 2, "same item twice in a row counts once; copied again after other text counts again");
  assert.deepEqual(errors, ["clipboard busy"]);
});

test("a failing item handler is reported, not thrown", () => {
  let i = 0;
  const read = () => (i++ === 0 ? "" : ITEM);
  const errors = [];
  const w = createClipboardWatcher(read, () => { throw new Error("boom"); }, { intervalMs: 60_000, onError: (e) => errors.push(e.message) });
  assert.doesNotThrow(() => w.tick());
  w.stop();
  assert.deepEqual(errors, ["boom"]);
});
