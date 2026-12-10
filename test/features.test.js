import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import { buildFilter } from "../src/filter.js";
import { defaultBuild } from "../src/profiles.js";
import { decodeBuild, encodeBuild, isFriendCode } from "../src/presets.js";
import { decodePobCode, linkToDownload, parsePobXml, pobToBuild } from "../src/pob.js";
import { evaluate, parseFilter, previewDrops, sampleDrops } from "../src/preview.js";
import { summarizePrices, validatePrices } from "../src/prices.js";

// ---------- Friend codes ----------

test("friend codes round-trip a build, without the level", () => {
  const build = {
    ...defaultBuild("Shadow"),
    ascendancy: "Infiltrator",
    strictness: "strict",
    characterLevel: 70,
    highlightBaseTypes: ["Moon Dagger"],
    showSalvage: false,
  };
  const code = encodeBuild(build);
  assert.ok(isFriendCode(code));
  assert.ok(code.length < 300, "short enough to paste in chat");
  assert.deepEqual(decodeBuild(code), { ...build, characterLevel: 1 });
});

test("bad friend codes give a readable error", () => {
  assert.throws(() => decodeBuild("hello"), /isn't a PoE2 Helper build code/);
  assert.throws(() => decodeBuild("POE2H1.@@@"), /damaged/);
});

// ---------- Path of Building import ----------

const POB_XML = `<?xml version="1.0" encoding="UTF-8"?>
<PathOfBuilding>
  <Build level="92" className="Shadow" ascendClassName="Assassin" targetVersion="0_1"/>
  <Items activeItemSet="1">
    <Item id="1">
      Rarity: RARE
      Doom Fang
      Moon Dagger
      Evasion: 0
    </Item>
    <Item id="2">
      Rarity: RARE
      Storm Shell
      Shrouded Vest
      Evasion: 300
      Energy Shield: 60
    </Item>
    <Item id="3">
      Rarity: UNIQUE
      Some &amp; Unique
      Glass Shank
    </Item>
    <ItemSet id="1" useSecondWeaponSet="false">
      <Slot name="Weapon 1" itemId="1"/>
      <Slot name="Weapon 2" itemId="3"/>
      <Slot name="Body Armour" itemId="2"/>
      <Slot name="Helmet" itemId="0"/>
    </ItemSet>
  </Items>
</PathOfBuilding>`;
const toCode = (xml) => deflateSync(Buffer.from(xml)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_");
const BASES = {
  Daggers: [{ name: "Glass Shank", dropLevel: 1 }, { name: "Moon Dagger", dropLevel: 45 }],
  "Body Armours": [{ name: "Shrouded Vest", dropLevel: 30 }],
};

test("recognizes build links from the three sites", () => {
  assert.deepEqual(linkToDownload("https://pobb.in/abc_123"), { site: "pobb.in", url: "https://pobb.in/pob/abc_123" });
  assert.equal(linkToDownload("https://maxroll.gg/poe2/pob/xyz9").url, "https://maxroll.gg/poe2/api/pob/xyz9");
  assert.equal(linkToDownload("https://pob.codes/b/Q1w2").url, "https://api.pob.codes/Q1w2/raw");
  assert.equal(linkToDownload("https://example.com/build"), null);
  assert.equal(linkToDownload("eNrtWVtv"), null);
});

test("decodes a Path of Building code and reads class, ascendancy and gear", () => {
  const pob = parsePobXml(decodePobCode(toCode(POB_XML)));
  assert.equal(pob.className, "Shadow");
  assert.equal(pob.ascendancy, "Assassin");
  assert.equal(pob.level, 92);
  assert.deepEqual(pob.equipped.map((i) => i.slot), ["Weapon 1", "Weapon 2", "Body Armour"]);
  assert.equal(pob.equipped[1].title, "Some & Unique");
});

test("turns a Path of Building build into filter settings", () => {
  const build = pobToBuild(parsePobXml(decodePobCode(toCode(POB_XML))), { basesByClass: BASES });
  assert.equal(build.className, "Shadow");
  assert.equal(build.ascendancy, "Assassin");
  assert.deepEqual(build.weaponClasses, ["Daggers"]);
  assert.deepEqual(build.defences.sort(), ["energyShield", "evasion"]);
  assert.deepEqual(build.highlightBaseTypes, ["Moon Dagger"], "unique bases aren't chase bases");
});

test("Path of Building errors are readable", () => {
  assert.throws(() => decodePobCode("short"), /doesn't look like/);
  assert.throws(() => decodePobCode("x".repeat(40)), /Couldn't read/);
  assert.throws(() => pobToBuild({ className: "Marauder", equipped: [] }), /doesn't know yet/);
});

// ---------- Filter preview ----------

test("preview follows first-match-wins like the game", () => {
  const blocks = parseFilter(`# A
Show
    Rarity Rare
    Class == "Bows"
    SetFontSize 44
# B
Hide
    Rarity Normal Magic
    AreaLevel >= 65
# C
Show
    SetFontSize 30`);
  assert.equal(evaluate(blocks, { Rarity: "Rare", Class: "Bows" }).comment, "A");
  assert.equal(evaluate(blocks, { Rarity: "Rare", Class: "Bows" }).style.fontSize, 44);
  assert.equal(evaluate(blocks, { Rarity: "Magic", Class: "Wands", AreaLevel: 70 }).shown, false);
  assert.equal(evaluate(blocks, { Rarity: "Magic", Class: "Wands", AreaLevel: 20 }).comment, "C");
});

test("preview of a real filter: own weapons shown, off-build gear hidden in strict maps", () => {
  const build = { ...defaultBuild("Ranger"), strictness: "strict", characterLevel: 80 };
  const results = previewDrops(buildFilter(build), sampleDrops(build, { areaLevel: 75 }));
  const find = (label) => results.find((r) => r.item.label.startsWith(label));
  assert.equal(find("Rare Bow").shown, true);
  assert.equal(find("Rare Bow").style.sound, 1);
  assert.equal(find("Unique").shown, true);
  assert.equal(find("Rare Two Hand Mace").shown, false);
  assert.equal(find("Normal boots, 12% quality").comment, "Salvage: gear with quality");
});

// ---------- Price tiers ----------

const ninja = {
  league: { id: "Dawn", name: "Dawn" },
  exchange: [
    {
      type: "Currency",
      body: {
        core: {
          primary: "exalted",
          items: [{ id: "divine", name: "Divine Orb" }],
        },
        // As poe.ninja sends it: names in the top-level items list.
        items: [
            { id: "divine", name: "Divine Orb" },
            { id: "mirror", name: "Mirror of Kalandra" },
            { id: "chaos", name: "Chaos Orb" },
            { id: "regal", name: "Regal Orb" },
            { id: "alch", name: "Orb of Alchemy" },
            { id: "annul", name: "Orb of Annulment" },
        ],
        lines: [
          { id: "divine", primaryValue: 200, sparkline: { data: [0, 10, -10, 0] } },
          { id: "mirror", primaryValue: 90000 },
          { id: "chaos", primaryValue: 10 },
          { id: "regal", primaryValue: 0.5 },
          { id: "alch", primaryValue: 0.3 },
          { id: "annul", primaryValue: 30 },
        ],
      },
    },
  ],
  uniques: [
    {
      type: "UniqueAccessories",
      body: {
        lines: [
          { name: "Cheap Ring", baseType: "Iron Ring", primaryValue: 2 },
          { name: "Great Ring", baseType: "Gold Ring", primaryValue: 400, listingCount: 12, sparkLine: { data: [0, 25, 0] } },
          { name: "Meh Ring", baseType: "Gold Ring", primaryValue: 5 },
        ],
      },
    },
  ],
};

test("price tiers are worked out in divines", () => {
  const p = summarizePrices(ninja);
  assert.equal(validatePrices(p), null);
  assert.equal(p.divineValue, 200);
  assert.deepEqual(p.tiers.topCurrency, ["Mirror of Kalandra", "Divine Orb"]);
  assert.deepEqual(p.tiers.goodCurrency, ["Orb of Annulment"]);
  assert.deepEqual(p.tiers.valuableUniqueBases, ["Gold Ring"]);
  assert.deepEqual(p.uniqueBases[0].names, ["Great Ring", "Meh Ring"]);
  // Week ranges from the sparkline
  const divine = p.currency.find((c) => c.name === "Divine Orb");
  assert.equal(divine.low, 0.9);
  assert.equal(divine.high, 1.1);
  const great = p.uniques.find((u) => u.name === "Great Ring");
  assert.deepEqual([great.divines, great.low, great.high, great.listings], [2, 2, 2.5, 12]);
});

test("price data without a divine price is rejected", () => {
  const p = summarizePrices({ ...ninja, exchange: [] });
  assert.ok(validatePrices(p));
});

test("filter highlights valuable currency and unique bases before anything else", () => {
  const prices = summarizePrices(ninja);
  const build = defaultBuild("Shadow");
  const text = buildFilter(build, { prices });
  assert.ok(text.indexOf("Top currency") < text.indexOf("# Uniques\nShow"));
  const results = previewDrops(text, sampleDrops(build, { areaLevel: 70, prices }));
  assert.equal(results.find((r) => r.item.BaseType === "Mirror of Kalandra").comment, "Top currency: worth 1+ divine");
  assert.match(results.find((r) => r.item.BaseType === "Gold Ring").comment, /0\.5\+ divine/);
  assert.doesNotMatch(buildFilter({ ...build, showPrices: false }, { prices }), /Top currency/);
});
