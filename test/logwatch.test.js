import { test } from "node:test";
import assert from "node:assert/strict";
import { appendFile, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lastLevelUp, lastZone, parseLevelUp, parseZone, readTail, watchLog } from "../src/logwatch.js";

const line = (name, cls, lvl) =>
  `2026/12/11 20:14:03 123456 abc [INFO Client 1234] : ${name} (${cls}) is now level ${lvl}`;

test("parses a level-up line", () => {
  assert.deepEqual(parseLevelUp(line("Blake Shadow", "Shadow", 12)), {
    character: "Blake Shadow",
    className: "Shadow",
    level: 12,
  });
});

test("ignores other lines, including chat that mentions levels", () => {
  assert.equal(parseLevelUp("2026/12/11 [INFO Client 1] : You have entered Clearfell."), null);
  assert.equal(parseLevelUp("2026/12/11 [INFO Client 1] @From Friend: I am now level 90 lol"), null);
});

test("finds the latest level-up in a log chunk", () => {
  const text = [line("A", "Shadow", 3), "noise", line("A", "Shadow", 4), "more noise"].join("\r\n");
  assert.equal(lastLevelUp(text).level, 4);
});

test("watcher reports only new level-ups", async () => {
  const dir = await mkdtemp(join(tmpdir(), "poe2-"));
  const log = join(dir, "Client.txt");
  await writeFile(log, line("A", "Shadow", 2) + "\n");
  assert.equal(lastLevelUp(await readTail(log)).level, 2);

  const seen = [];
  const stop = watchLog(log, (hit) => seen.push(hit.level), { intervalMs: 20 });
  await new Promise((r) => setTimeout(r, 60));
  await appendFile(log, line("A", "Shadow", 3) + "\n");
  await new Promise((r) => setTimeout(r, 100));
  stop();
  assert.deepEqual(seen, [3]);
});

test("reads zone changes", () => {
  assert.deepEqual(parseZone('2026/12/11 20:14:03 1 abc [DEBUG Client 1] Generating level 12 area "G1_5" with seed 123'), { areaId: "G1_5", level: 12 });
  assert.deepEqual(parseZone("2026/12/11 20:14:05 1 abc [INFO Client 1] : You have entered Ogham Farmlands."), { name: "Ogham Farmlands" });
  assert.equal(parseZone("2026/12/11 [INFO Client 1] @From Friend: You have entered my heart."), null);
  assert.equal(lastZone("a\n[INFO Client 1] : You have entered Clearfell.\nb").name, "Clearfell");
});
