import { test } from "node:test";
import assert from "node:assert/strict";
import { openRewards, resolveZone, rewardId, rewardsInZone } from "../src/campaign.js";
import { parseGems, parseQuestRewards, parseUniques, parseWorldAreas } from "../src/pobdata.js";

const QUEST_LUA = `return {
	{
		["Act"] = 1,
		["Area"] = "Clearfell",
		["Info"] = "Beira",
		["Stat"] = "+10% to Cold Resistance",
		["AreaLevel"] = 2,
	},
	{
		["Act"] = 2,
		["Area"] = "Valley of the Titans",
		["Info"] = "Medallion",
		["Options"] = {
			"30% increased Charm Charges Gained\\n\\t+1 Charm Slot",
			"30% increased Charm Effect Duration\\n\\t+1 Charm Slot",
		},
		["AreaLevel"] = 26,
	},
}`;
const AREAS_LUA = `worldAreas["G1_2"] = {
	name = "Clearfell (Act 1)",
	baseName = "Clearfell",
	act = 1,
	level = 2,
	isMap = false,
	isHideout = false,
}
worldAreas["HideoutX"] = {
	name = "Hideout",
	baseName = "Hideout",
	act = 1,
	level = 20,
	isMap = false,
	isHideout = true,
}
`;
const GEMS_LUA = `return {
	["Metadata/Items/Gems/SkillGemLightningArrow"] = {
		name = "Lightning Arrow",
		gemType = "Attack",
		tagString = "AoE, Projectile",
		weaponRequirements = "Bow",
		Tier = 1,
	},
}`;
const UNIQUES_LUA = `return {
-- Ring
[[
Andvarius
Gold Ring
Implicits: 1
]],[[
Perandus Seal
Gold Ring
]],
}`;

test("parses Path of Building quest rewards, zones, gems and uniques", () => {
  const rewards = parseQuestRewards(QUEST_LUA);
  assert.deepEqual(rewards[0], { act: 1, area: "Clearfell", from: "Beira", reward: "+10% to Cold Resistance", areaLevel: 2, passivePoints: null });
  assert.match(rewards[1].reward, /^Choose: 30% increased Charm Charges Gained \+1 Charm Slot \/ /);
  assert.deepEqual(parseWorldAreas(AREAS_LUA), { G1_2: { name: "Clearfell", act: 1, level: 2 } });
  assert.deepEqual(parseGems(GEMS_LUA), { "Lightning Arrow": { type: "Attack", tier: 1, tags: "AoE, Projectile", weapons: "Bow" } });
  assert.deepEqual(parseUniques(UNIQUES_LUA), [{ name: "Andvarius", base: "Gold Ring" }, { name: "Perandus Seal", base: "Gold Ring" }]);
});

test("zones resolve by id or name, and rewards are found by zone", () => {
  const areas = parseWorldAreas(AREAS_LUA);
  assert.deepEqual(resolveZone({ areaId: "G1_2", level: 2 }, areas), { id: "G1_2", name: "Clearfell", act: 1, level: 2, map: false });
  assert.equal(resolveZone({ name: "Clearfell" }, areas).act, 1);
  const rewards = parseQuestRewards(QUEST_LUA);
  assert.equal(rewardsInZone(rewards, "Clearfell")[0].from, "Beira");
  const done = { [rewardId(rewards[0])]: true };
  assert.deepEqual(openRewards(rewards, done, 2).map((r) => r.area), ["Valley of the Titans"]);
});

import { libraryOptions, rememberBuild, validEntry, validateBuilds, findBuildLinks } from "../src/library.js";

test("build library entries are checked and sorted for the chosen class", () => {
  const ok = { name: "Lightning Arrow", className: "Ranger", ascendancy: "Deadeye", source: "https://pobb.in/abc123" };
  assert.equal(validEntry(ok), null);
  assert.match(validEntry({ ...ok, source: "https://example.com/x" }), /must be/);
  assert.match(validateBuilds({ builds: [ok, { ...ok, className: "Bard" }] }), /entry 2: unknown class Bard/);
  const opts = libraryOptions([ok, { ...ok, name: "Ice Shot", className: "Witch", ascendancy: "Lich" }], [], "Witch");
  assert.deepEqual(opts.group.map((b) => b.label), ["Witch / Lich: Ice Shot", "Ranger / Deadeye: Lightning Arrow"]);
});

test("imports are remembered newest first without repeats", () => {
  let mine = rememberBuild([], { name: "A", className: "Ranger", source: "x1" });
  mine = rememberBuild(mine, { name: "B", className: "Ranger", source: "x2" });
  mine = rememberBuild(mine, { name: "A again", className: "Ranger", source: "x1" });
  assert.deepEqual(mine.map((b) => b.name), ["A again", "B"]);
  assert.match(findBuildLinks("Shadow")[1].url, /value%5D=shadow$/);
});
