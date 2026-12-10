import { test } from "node:test";
import assert from "node:assert/strict";
import {
  applyGameData,
  basesByFilterClass,
  basesFor,
  normalizeRows,
  toFilterClass,
  validateGameData,
} from "../src/gamedata.js";
import { buildFilter } from "../src/filter.js";
import { ITEM_CLASSES, defaultBuild } from "../src/profiles.js";

// The wiki uses singular class names.
const WIKI_NAMES = [
  "Dagger", "Bow", "Quiver", "Body Armour", "Helmet", "Gloves", "Boots",
  "Ring", "Amulet", "Belt", "Wand", "Staff",
];
const CLASS_NAMES = WIKI_NAMES.map(toFilterClass);
const rows = [
  { name: "Moon Dagger", class: "Dagger", drop_level: "45" },
  { name: "Glass Shank", class: "Dagger", drop_level: "1" },
  { name: "Glass Shank", class: "Dagger", drop_level: "3" }, // duplicate row
  ...WIKI_NAMES.slice(1).map((c, i) => ({ name: `${c} base`, class: c, drop_level: String(i + 1) })),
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

test("wiki singular names map to filter class names", () => {
  assert.deepEqual(
    ["Dagger", "Staff", "Quarterstaff", "Focus", "Body Armour", "Gloves", "Boots", "One Hand Sword"].map(toFilterClass),
    ["Daggers", "Staves", "Quarterstaves", "Foci", "Body Armours", "Gloves", "Boots", "One Hand Swords"],
  );
  for (const n of ["Daggers", "Staves", "Foci", "Body Armours"]) assert.equal(toFilterClass(n), n);
});

test("older data files with singular keys still work", () => {
  const old = { ...data, itemClasses: WIKI_NAMES, bases: { Dagger: data.bases.Daggers } };
  assert.equal(applyGameData(ITEM_CLASSES, old).Daggers.confirmed, true);
  assert.deepEqual(Object.keys(basesByFilterClass(old)), ["Daggers"]);
});
