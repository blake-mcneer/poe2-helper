import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findLinksInPage, looksLikeBuildFile, parseBuildFile, plainText } from "../src/buildfile.js";

const tree = JSON.parse(readFileSync(new URL("../data/tree.json", import.meta.url), "utf8"));
const pobData = JSON.parse(readFileSync(new URL("../data/pob-data.json", import.meta.url), "utf8"));

// Shaped like Grinding Gear's documented example (Titan Warrior).
const FILE = JSON.stringify({
  name: "Earthquake Titan",
  author: "Someone",
  ascendancy: "Warrior1",
  passives: [
    "ailments38",
    { id: "mana_regeneration49", level_interval: [30, 100], additional_text: "<red>{Take this early}" },
    { id: "AscendancyWarrior1Notable2", level_interval: [0, 100] },
    "not_a_real_node",
  ],
  skills: [
    { id: "Metadata/Items/Gems/SkillGemEarthquake", support_skills: ["Metadata/Items/Gems/SkillGemBrutalitySupport", "Metadata/Items/Gems/SupportGemSomethingNew"] },
  ],
  inventory_slots: [
    { inventory_id: "Weapon1", additional_text: "<b>{Two Hand Mace}: Physical damage; Attack speed" },
    { inventory_id: "BodyArmour1", unique_name: "Kaom's Heart" },
  ],
});

test("recognizes build files", () => {
  assert.ok(looksLikeBuildFile(FILE));
  assert.ok(!looksLikeBuildFile("{\"hello\":1}"));
  assert.ok(!looksLikeBuildFile("eNrtWVtv"));
});

test("reads class, gems, gear and leveling stages from a build file", () => {
  const { build, guide, info } = parseBuildFile(FILE, { tree, pobData });
  assert.equal(build.className, "Warrior");
  assert.equal(build.ascendancy, "Titan");
  assert.equal(info.name, "Earthquake Titan");
  assert.equal(info.unknownPassives, 1);
  assert.deepEqual(guide.skills[0].gems.map((g) => [g.name, g.support]), [
    ["Earthquake", false],
    ["Brutality I", true],
    ["Something New", true],
  ]);
  assert.deepEqual(guide.gear.map((g) => [g.slot, g.rarity, g.title]), [["Weapon 1", "RARE", null], ["Body Armour", "UNIQUE", "Kaom's Heart"]]);
  assert.deepEqual(guide.gear[0].mods, ["Two Hand Mace: Physical damage", "Attack speed"]);
  // Two stages: level 0 (2 known nodes) and level 30 (adds one).
  assert.deepEqual(guide.specs.map((s) => [s.title, s.nodeCount]), [["From level 0", 2], ["From level 30", 3]]);
  assert.deepEqual(guide.specs[1].nodes.map((n) => n.name), ["Ancestral Empowerment", ...guide.specs[1].nodes.slice(1).map((n) => n.name)]);
});

test("weapon types come from what the skills need", () => {
  const bow = JSON.stringify({ name: "Bow", ascendancy: "Ranger1", skills: ["Metadata/Items/Gems/SkillGemLightningArrow"] });
  assert.deepEqual(parseBuildFile(bow, { tree, pobData }).build.weaponClasses, ["Bows"]);
});

test("build file errors are readable", () => {
  assert.throws(() => parseBuildFile("{nope", { tree }), /isn't valid/);
  assert.throws(() => parseBuildFile(JSON.stringify({ name: "X", ascendancy: "Bard1" }), { tree }), /doesn't know yet/);
});

test("strips planner markup", () => {
  assert.equal(plainText("<red>{Hello} <rgb(1, 2, 3)>{world}</rgb>"), "Hello world");
});

test("finds build links inside a guide page", () => {
  const html = `<a href="https://maxroll.gg/poe2/pob/abc123">PoB</a> <a href="https://example.com/x">x</a>
    <a href="https://cdn.mobalytics.gg/files/titan.build?v=2">Download Build File</a> <a href="https://pobb.in/Zz9">pobb</a>`;
  assert.deepEqual(findLinksInPage(html), ["https://maxroll.gg/poe2/pob/abc123", "https://cdn.mobalytics.gg/files/titan.build?v=2", "https://pobb.in/Zz9"]);
});
