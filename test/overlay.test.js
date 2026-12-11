import { test } from "node:test";
import assert from "node:assert/strict";
import { checkItem, looksLikeItem, parseItemText } from "../src/itemcheck.js";
import { parseGuide, specForLevel, statKey } from "../src/guide.js";
import { classForBase } from "../src/pob.js";
import { namedNodes } from "../src/tree.js";
import { defaultBuild } from "../src/profiles.js";

// Real Ctrl+C text (from Exiled Exchange 2's parser tests).
const RARE_BOW = `Item Class: Bows
Rarity: Rare
Oblivion Strike
Rider Bow
--------
Physical Damage: 36-61
Elemental Damage: 27-36 (fire), 9-13 (cold), 5-82 (lightning)
Critical Hit Chance: 5.00%
Attacks per Second: 1.20
--------
Requires: Level 51, 103 (augmented) Dex
--------
Item Level: 80
--------
{ Prefix Modifier "Shocking" (Tier: 4) — Damage, Elemental, Lightning, Attack }
Adds 5(1-5) to 82(62-89) Lightning Damage
{ Prefix Modifier "Scorching" (Tier: 5) — Damage, Elemental, Fire, Attack }
Adds 27(20-30) to 36(31-46) Fire Damage
{ Suffix Modifier "of Radiance" (Tier: 1) — Attack }
+57(41-60) to Accuracy Rating
15% increased Light Radius
`;
const QUALITY_BOOTS = `Item Class: Boots
Rarity: Normal
Superior Leather Shoes
--------
Quality: +12% (augmented)
Evasion Rating: 30 (augmented)
--------
Requires: Level 5
--------
Item Level: 14
`;
const DIVINES = `Item Class: Stackable Currency
Rarity: Currency
Divine Orb
--------
Stack Size: 3/20
--------
Randomises the numeric values of the random modifiers on an item
--------
Right click this item then left click on an item to apply it.
`;

test("recognizes copied item text", () => {
  assert.ok(looksLikeItem(RARE_BOW));
  assert.ok(!looksLikeItem("hello world"));
});

test("parses a copied rare", () => {
  const i = parseItemText(RARE_BOW);
  assert.equal(i.itemClass, "Bows");
  assert.equal(i.rarity, "Rare");
  assert.equal(i.name, "Oblivion Strike");
  assert.equal(i.baseType, "Rider Bow");
  assert.equal(i.itemLevel, 80);
  assert.deepEqual(i.mods, [
    "Adds 5(1-5) to 82(62-89) Lightning Damage",
    "Adds 27(20-30) to 36(31-46) Fire Damage",
    "+57(41-60) to Accuracy Rating",
    "15% increased Light Radius",
  ]);
});

test("parses quality, defences and stack size", () => {
  const b = parseItemText(QUALITY_BOOTS);
  assert.equal(b.baseType, "Leather Shoes");
  assert.equal(b.quality, 12);
  assert.equal(b.evasion, 30);
  assert.equal(parseItemText(DIVINES).stackSize, 3);
});

test("stat keys ignore numbers, ranges and tags", () => {
  assert.equal(statKey("Adds 5(1-5) to 82(62-89) Lightning Damage"), statKey("Adds 3 to 70 Lightning Damage"));
  assert.equal(statKey("+57 to Accuracy Rating (rune)"), "# to accuracy rating");
});

test("item verdicts", () => {
  const ranger = { ...defaultBuild("Ranger"), characterLevel: 40 };
  assert.equal(checkItem(parseItemText(RARE_BOW), ranger).verdict, "build");
  assert.equal(checkItem(parseItemText(RARE_BOW), defaultBuild("Witch")).verdict, "skip");
  assert.equal(checkItem(parseItemText(QUALITY_BOOTS), defaultBuild("Witch")).verdict, "salvage");
  const prices = { currency: [{ name: "Divine Orb", divines: 1, low: 0.9, high: 1.2 }], uniqueBases: [], uniques: [] };
  const v = checkItem(parseItemText(DIVINES), ranger, { prices });
  assert.equal(v.verdict, "valuable");
  assert.equal(v.reasons[0], "Worth about 3 div (3 at 1 div each)");
  assert.equal(v.reasons[1], "2.7 div to 3.6 div this week");
});

// A build with two leveling trees, gear and gems.
const TREE = { nodes: { 100: { n: "Iron Will", k: "notable", s: ["stuff"] }, 200: { n: "Zealot's Oath", k: "keystone", s: [] }, 300: { n: "Gathering Winds", k: "notable", a: "Deadeye", s: [] } } };
const XML = `<PathOfBuilding><Build className="Ranger" ascendClassName="Deadeye" level="90"/>
<Tree activeSpec="2">
  <Spec title="Level 30" treeVersion="0_5" nodes="1,100"></Spec>
  <Spec title="Level 70 endgame" treeVersion="0_5" nodes="1,100,200,300,5"></Spec>
</Tree>
<Items><Item id="1">Rarity: RARE
Storm Bow
Rider Bow
Item Level: 82
Quality: 20
Implicits: 0
{range:0.5}Adds 10 to 90 Lightning Damage
+60 to Accuracy Rating
20% increased Attack Speed</Item>
<ItemSet id="1"><Slot name="Weapon 1" itemId="1"/><Slot name="Weapon 1 Swap" itemId="1"/></ItemSet></Items>
<Skills><SkillSet id="1"><Skill enabled="true" label="Main"><Gem nameSpec="Lightning Arrow" gemId="Metadata/Items/Gems/SkillGemLightningArrow" enabled="true"/><Gem nameSpec="Martial Tempo" gemId="Metadata/Items/Gems/SupportGemMartialTempo" enabled="true"/></Skill></SkillSet></Skills>
</PathOfBuilding>`;
const BASES = { Bows: [{ name: "Rider Bow", dropLevel: 40 }] };

test("reads gear targets, trees and gems from a build", () => {
  const g = parseGuide(XML, { tree: TREE, basesByClass: BASES, classForBase });
  assert.deepEqual(g.gear.map((x) => [x.slot, x.base, x.itemClass]), [["Weapon 1", "Rider Bow", "Bows"]]);
  assert.deepEqual(g.gear[0].mods, ["Adds 10 to 90 Lightning Damage", "+60 to Accuracy Rating", "20% increased Attack Speed"]);
  assert.deepEqual(g.specs.map((s) => [s.title, s.level, s.nodes.length]), [["Level 30", 30, 1], ["Level 70 endgame", 70, 3]]);
  assert.deepEqual(g.specs[1].nodes.map((n) => n.name), ["Gathering Winds", "Zealot's Oath", "Iron Will"]);
  assert.deepEqual(g.skills, [{ label: "Main", gems: [{ name: "Lightning Arrow", support: false }, { name: "Martial Tempo", support: true }] }]);
});

test("picks the tree stage for a level", () => {
  const g = parseGuide(XML, { tree: TREE });
  assert.equal(specForLevel(g.specs, 10).title, "Level 30");
  assert.equal(specForLevel(g.specs, 45).title, "Level 30");
  assert.equal(specForLevel(g.specs, 80).title, "Level 70 endgame");
});

test("named nodes put ascendancy and keystones first", () => {
  const n = namedNodes(TREE, ["100", "200", "999"]);
  assert.deepEqual(n.map((x) => x.name), ["Zealot's Oath", "Iron Will"]);
});

test("copied rare matching the build's target mods is an upgrade", () => {
  const g = parseGuide(XML, { tree: TREE, basesByClass: BASES, classForBase });
  const ranger = { ...defaultBuild("Ranger"), characterLevel: 80 };
  const v = checkItem(parseItemText(RARE_BOW), ranger, { guide: g, basesByClass: BASES });
  assert.equal(v.verdict, "upgrade");
  assert.match(v.reasons[0], /Weapon 1: the build's base, 2 of 3 target mods/);
});

const UNIQUE_RING = `Item Class: Rings
Rarity: Unique
Blackheart
Iron Ring
--------
Item Level: 50
--------
+2 to maximum Life
`;

test("unique price with a range, in exalted when under a divine", () => {
  const prices = {
    exaltedDivines: 0.01,
    currency: [],
    uniqueBases: [],
    uniques: [{ name: "Blackheart", baseType: "Iron Ring", divines: 0.05, low: 0.04, high: 0.08, listings: 4 }],
  };
  const v = checkItem(parseItemText(UNIQUE_RING), defaultBuild("Witch"), { prices });
  assert.deepEqual(v.reasons.slice(0, 3), [
    "Blackheart: about 5 ex",
    "4 ex to 8 ex this week",
    "Only 4 listed, so the price is rough",
  ]);
});

test("unidentified uniques list what they could be, priciest first", () => {
  const text = `Item Class: Rings
Rarity: Unique
Gold Ring
--------
Item Level: 70
--------
Unidentified
`;
  const prices = { exaltedDivines: 0.01, currency: [], uniqueBases: [], uniques: [{ name: "Andvarius", baseType: "Gold Ring", divines: 3, listings: 50 }] };
  const v = checkItem(parseItemText(text), defaultBuild("Witch"), { prices, uniquesByBase: { "Gold Ring": ["Perandus Seal", "Andvarius", "Ventor's Gamble"] } });
  assert.equal(v.verdict, "valuable");
  assert.equal(v.headline, "Unidentified: one of 3 uniques");
  assert.equal(v.reasons[0], "Could be Andvarius (3 div), Perandus Seal, Ventor's Gamble");
});

test("item detection tolerates odd clipboard formatting", () => {
  assert.ok(looksLikeItem("﻿\r\n" + RARE_BOW.replace(/\n/g, "\r\n")));
  assert.ok(looksLikeItem("  " + RARE_BOW));
  assert.ok(looksLikeItem("Item Class: Bows\rRarity: Rare\rX\rRider Bow\r--------\r"));
  assert.equal(parseItemText("﻿" + RARE_BOW.replace(/\n/g, "\r\n")).baseType, "Rider Bow");
  assert.ok(!looksLikeItem("Rarity is a word in this sentence"));
});
