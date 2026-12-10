import { test } from "node:test";
import assert from "node:assert/strict";
import { buildFilter, validateConfig } from "../src/filter.js";

const base = {
  name: "Test",
  strictness: "regular",
  weaponClasses: ["Bows"],
  armourClasses: ["Gloves"],
  highlightBaseTypes: [],
};

test("rejects unknown strictness", () => {
  assert.ok(validateConfig({ ...base, strictness: "extreme" }).length > 0);
});

test("uniques come first so nothing hides them", () => {
  const text = buildFilter(base);
  assert.ok(text.indexOf("Rarity Unique") < text.indexOf("Hide"));
});

test("build classes appear in the rares block", () => {
  assert.match(buildFilter(base), /Class == "Bows" "Gloves"/);
});

test("soft strictness hides nothing", () => {
  assert.doesNotMatch(buildFilter({ ...base, strictness: "soft" }), /^Hide/m);
});

test("strict hides off-build rares in maps", () => {
  assert.match(buildFilter({ ...base, strictness: "strict" }), /Off-build rares/);
});

test("chase bases get their own block when set", () => {
  const text = buildFilter({ ...base, highlightBaseTypes: ["Expert Bow"] });
  assert.match(text, /BaseType == "Expert Bow"/);
});
