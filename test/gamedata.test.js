import { test } from "node:test";
import assert from "node:assert/strict";
import { applyGameData, basesFor, normalizeRows, validateGameData } from "../src/gamedata.js";
import { buildFilter } from "../src/filter.js";
import { ITEM_CLASSES, defaultBuild } from "../src/profiles.js";

const CLASS_NAMES = [
  "Daggers", "Bows", "Quivers", "Body Armours", "Helmets", "Gloves", "Boots",
  "Rings", "Amulets", "Belts", "Wands", "Staves",
];
const rows = [
  { name: "Moon Dagger", class: "Daggers", drop_level: "45" },
  { name: "Glass Shank", class: "Daggers", drop_level: "1" },
  { name: "Glass Shank", class: "Daggers", drop_level: "3" }, // duplicate row
  ...CLASS_NAMES.slice(1).map((c, i) => ({ name: `${c} base`, class: c, drop_level: String(i + 1) })),
];
const data = normalizeRows(rows, { source: "test" });

test("normalizes wiki rows into classes and sorted bases", () => {
  assert.deepEqual(data.itemClasses, [...CLASS_NAMES].sort());
  assert.deepEqual(data.bases.Daggers, [
    { name: "Glass Shank", dropLevel: 1 },
    { name: "Moon Dagger", dropLevel: 45 },
  ]);
  assert.equal(validateGameData(data), null);
});

test("rejects data that looks broken", () => {
  assert.ok(validateGameData(normalizeRows(rows.slice(0, 3), { source: "t" })));
  assert.ok(validateGameData(null));
});

test("wiki-listed classes become confirmed, others keep their flag", () => {
  const classes = applyGameData(ITEM_CLASSES, data);
  assert.equal(classes.Daggers.confirmed, true);
  assert.equal(classes.Traps.confirmed, false);
  assert.equal(ITEM_CLASSES.Daggers.confirmed, false, "original table untouched");
});

test("bad data changes nothing", () => {
  assert.deepEqual(applyGameData(ITEM_CLASSES, { itemClasses: [] }), ITEM_CLASSES);
});

test("confirmed 1.0 classes are used in hide rules for other builds", () => {
  const ranger = { ...defaultBuild("Ranger"), strictness: "strict", characterLevel: 80 };
  assert.doesNotMatch(buildFilter(ranger), /Hide[^#]*"Daggers"/);
  const withData = buildFilter(ranger, { itemClasses: applyGameData(ITEM_CLASSES, data) });
  assert.match(withData, /Hide[^#]*"Daggers"/);
});

test("lists bases for chosen classes", () => {
  assert.deepEqual(basesFor(data, ["Daggers"]).map((b) => b.name), ["Glass Shank", "Moon Dagger"]);
  assert.deepEqual(basesFor(null, ["Daggers"]), []);
});
