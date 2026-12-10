import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFilter, validateBuild } from "../src/filter.js";
import { CLASSES, HIDEABLE_GEAR, ITEM_CLASSES, defaultBuild, phaseForLevel } from "../src/profiles.js";

const shadow = (over = {}) => ({ ...defaultBuild("Shadow"), ...over });
const blocks = (text) => text.split(/\n(?=# )/);

test("every class builds a valid filter at every phase and strictness", () => {
  for (const name of Object.keys(CLASSES)) {
    for (const level of [1, 40, 80]) {
      for (const strictness of ["soft", "regular", "strict"]) {
        const text = buildFilter({ ...defaultBuild(name), characterLevel: level, strictness });
        assert.match(text, /Rarity Unique/);
        assert.match(text, /# Everything else\nShow/);
      }
    }
  }
});

test("every class profile only uses known item classes", () => {
  for (const [name, p] of Object.entries(CLASSES)) {
    for (const w of p.weapons) assert.ok(ITEM_CLASSES[w], `${name}: ${w}`);
  }
});

test("rejects unknown strictness and item classes", () => {
  assert.ok(validateBuild(shadow({ strictness: "extreme" })).length);
  assert.ok(validateBuild(shadow({ weaponClasses: ["Laser Guns"] })).length);
});

test("phases follow character level", () => {
  assert.equal(phaseForLevel(1).id, "early");
  assert.equal(phaseForLevel(45).id, "campaign");
  assert.equal(phaseForLevel(90).id, "endgame");
});

test("uniques and currency come before any hide rule", () => {
  const text = buildFilter(shadow({ strictness: "strict", characterLevel: 80 }));
  const firstHide = text.indexOf("\nHide");
  assert.ok(text.indexOf("Rarity Unique") < firstHide);
  assert.ok(text.indexOf("Stackable Currency") < firstHide);
});

test("build weapons are highlighted", () => {
  assert.match(buildFilter(shadow()), /# Rare weapons for your build\nShow\n    Rarity Rare\n    Class == "Daggers"/);
});

test("unconfirmed class names are never used in hide rules", () => {
  for (const c of HIDEABLE_GEAR) assert.ok(ITEM_CLASSES[c].confirmed, c);
  const text = buildFilter(shadow({ strictness: "strict", characterLevel: 80 }));
  for (const b of blocks(text).filter((b) => b.includes("\nHide"))) {
    assert.doesNotMatch(b, /Daggers|Traps|Swords|Talismans/);
  }
});

test("hide rules never hide the player's own weapon types", () => {
  const ranger = { ...defaultBuild("Ranger"), strictness: "strict", characterLevel: 40 };
  for (const b of blocks(buildFilter(ranger)).filter((b) => b.includes("\nHide"))) {
    assert.doesNotMatch(b, /"Bows"/);
  }
});

test("soft strictness hides nothing", () => {
  assert.doesNotMatch(buildFilter(shadow({ strictness: "soft", characterLevel: 80 })), /^Hide/m);
});

test("crafting bases only appear in endgame", () => {
  assert.doesNotMatch(buildFilter(shadow({ characterLevel: 20 })), /Crafting bases/);
  assert.match(buildFilter(shadow({ characterLevel: 70 })), /Crafting bases/);
});

test("early leveling shows normal weapons of your type", () => {
  assert.match(buildFilter(shadow({ characterLevel: 5 })), /Leveling: normal weapons/);
  assert.doesNotMatch(buildFilter(shadow({ characterLevel: 40 })), /Leveling: normal weapons/);
});

test("chase bases get their own loud block", () => {
  assert.match(buildFilter(shadow({ highlightBaseTypes: ["Moon Dagger"] })), /BaseType == "Moon Dagger"/);
});
