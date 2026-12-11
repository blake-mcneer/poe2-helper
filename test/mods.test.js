import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bestTierFor, itemTags, parseModItem, rateMods, ratingSummary, template, values } from "../src/mods.js";
import { checkItem, parseItemText } from "../src/itemcheck.js";
import { defaultBuild } from "../src/profiles.js";

const data = JSON.parse(readFileSync(new URL("../data/mods.json", import.meta.url), "utf8"));

const GLOVES = `Item Class: Gloves
Rarity: Rare
Grim Grasp
Suede Bracers
--------
Evasion Rating: 120
--------
Item Level: 75
--------
+92 to maximum Life
+38% to Cold Resistance
12% increased Attack Speed
`;
const BOW = `Item Class: Bows
Rarity: Rare
Oblivion Strike
Rider Bow
--------
Item Level: 80
--------
+57(41-60) to Accuracy Rating
15% increased Light Radius
`;

test("templates and values ignore numbers and advanced-copy ranges", () => {
  assert.equal(template("Adds (1-4) to (63-82) Lightning Damage"), "adds # to # lightning damage");
  assert.equal(template("+(85-99) to maximum Life"), "# to maximum life");
  assert.deepEqual(values("Adds 5(1-5) to 82(62-89) Lightning Damage"), [5, 82]);
});

test("parses ModItem.lua entries", () => {
  const lua = `\t["IncreasedLife7"] = { type = "Prefix", affix = "Rotund", "+(85-99) to maximum Life", statOrder = { 887 }, level = 46, group = "IncreasedLife", weightKey = { "gloves", "default", }, weightVal = { 1, 0 }, modTags = { "resource", "life" }, tradeHashes = { } },`;
  const [m] = parseModItem(lua);
  assert.deepEqual([m.type === "Prefix" ? "P" : m.type, m.affix, m.texts, m.level, m.group, m.tags], ["Prefix", "Rotund", ["+(85-99) to maximum Life"], 46, "IncreasedLife", ["resource", "life"]].map((x, i) => (i === 0 ? "P" : x)));
});

test("item tags follow class and defences", () => {
  assert.deepEqual(itemTags({ itemClass: "Gloves", evasion: 10 }), ["gloves", "dex_armour", "armour"]);
  assert.deepEqual(itemTags({ itemClass: "Bows" }), ["bow", "weapon", "two_hand_weapon", "ranged"]);
});

test("rates life, resistance and attack speed on gloves", () => {
  const rated = rateMods(parseItemText(GLOVES), data, { build: defaultBuild("Ranger") });
  const life = rated.find((r) => /Life/.test(r.line));
  assert.equal(life.range, "85-99");
  assert.equal(life.kind, "prefix");
  assert.ok(life.tier >= 1 && life.tier < life.tiers);
  assert.equal(Math.round(life.roll * 100), 50);
  assert.ok(rated.every((r) => r.forBuild), "life, resistance and attack speed all matter to a bow Ranger");
  assert.match(ratingSummary(rated), /3 of 3 useful for your build/);
});

test("hybrid modifiers match the tier whose other line is on the item", () => {
  const rated = rateMods(parseItemText(BOW), data, { build: defaultBuild("Ranger") });
  const acc = rated.find((r) => /Accuracy/.test(r.line));
  assert.equal(acc.range, "41-60");
  assert.equal(acc.forBuild, true);
  assert.equal(rated.find((r) => /Light Radius/.test(r.line)).forBuild, false, "light radius isn't a build stat");
});

test("guide target modifiers are marked", () => {
  const rated = rateMods(parseItemText(GLOVES), data, { build: defaultBuild("Witch"), guideMods: ["+(100-119) to maximum Life"] });
  assert.equal(rated.find((r) => /Life/.test(r.line)).forGuide, true);
});

test("the item check includes ratings for rares", () => {
  const v = checkItem(parseItemText(GLOVES), defaultBuild("Ranger"), { modsData: data });
  assert.equal(v.mods.length, 3);
  assert.ok(v.ratingSummary);
});

test("best tier for the guide's cheat sheet", () => {
  const best = bestTierFor("+(85-99) to maximum Life", data, "Gloves");
  assert.match(best.text, /to maximum Life/);
  assert.ok(best.level >= 46);
});
