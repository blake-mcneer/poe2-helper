// Reads game data out of Path of Building (PoE2)'s Lua data files: campaign
// quest rewards, zones, gems and which uniques exist on which base. Path of
// Building is MIT licensed; its data files say "(c) Grinding Gear Games".
// The files are generated tables with a regular layout, so plain pattern
// matching is enough; no Lua interpreter needed.

export const POB_DATA_FILE = "data/pob-data.json";

const str = (block, key) => new RegExp(`\\[?"?${key}"?\\]?\\s*=\\s*"((?:[^"\\\\]|\\\\.)*)"`).exec(block)?.[1]?.replace(/\\(.)/g, "$1") ?? null;
const num = (block, key) => {
  const v = new RegExp(`\\[?"?${key}"?\\]?\\s*=\\s*(-?\\d+)`).exec(block)?.[1];
  return v === undefined ? null : Number(v);
};
const bool = (block, key) => new RegExp(`\\b${key}\\s*=\\s*true`).test(block);

// Splits a Lua list of tables ("{ ... }, { ... }") into the inner texts,
// honouring nested braces.
function topLevelTables(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "{") {
      if (depth === 1) start = i;
      depth++;
    } else if (ch === "}") {
      depth--;
      if (depth === 1 && start >= 0) {
        out.push(text.slice(start + 1, i));
        start = -1;
      }
    }
  }
  return out;
}

// Campaign quest rewards: permanent bonuses players shouldn't skip.
export function parseQuestRewards(lua) {
  return topLevelTables(lua)
    .map((b) => {
      const optionsBlock = /\["Options"\]\s*=\s*\{([\s\S]*?)\}/.exec(b)?.[1];
      const options = optionsBlock
        ? [...optionsBlock.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\n\\t|\\n|\\t/g, " ").replace(/\s+/g, " ").trim())
        : [];
      return {
        act: num(b, "Act"),
        area: str(b, "Area"),
        from: str(b, "Info"),
        reward: str(b, "Stat") ?? (options.length ? `Choose: ${options.join(" / ")}` : null),
        areaLevel: num(b, "AreaLevel"),
        passivePoints: num(b, "questPoints"),
      };
    })
    .filter((r) => r.act && r.area && r.reward);
}

// Zones: id -> name, act and level, for reading "where am I" from the log.
export function parseWorldAreas(lua) {
  const areas = {};
  for (const m of lua.matchAll(/worldAreas\["([^"]+)"\]\s*=\s*\{([\s\S]*?)\n\}/g)) {
    const [, id, b] = m;
    const name = str(b, "baseName") ?? str(b, "name");
    const level = num(b, "level");
    if (!name || !level || bool(b, "isHideout")) continue;
    areas[id] = { name, act: num(b, "act"), level, ...(bool(b, "isMap") ? { map: true } : {}) };
  }
  return areas;
}

// Gem game ids ("Metadata/Items/Gems/SkillGemEarthquake") -> names.
export function parseGemIds(lua) {
  const ids = {};
  for (const m of lua.matchAll(/\["(Metadata\/Items\/Gems\/[^"]+)"\]\s*=\s*\{([\s\S]*?)\n\t\},/g)) {
    const name = str(m[2], "name");
    if (name) ids[m[1]] = name;
  }
  return ids;
}

// Gems: name -> tier, type, tags and weapon requirements.
export function parseGems(lua) {
  const gems = {};
  for (const m of lua.matchAll(/\["(Metadata\/Items\/Gems\/[^"]+)"\]\s*=\s*\{([\s\S]*?)\n\t\},/g)) {
    const b = m[2];
    const name = str(b, "name");
    if (!name || gems[name]) continue;
    gems[name] = {
      type: str(b, "gemType"),
      tier: num(b, "Tier"),
      tags: str(b, "tagString"),
      ...(str(b, "weaponRequirements") ? { weapons: str(b, "weaponRequirements") } : {}),
    };
  }
  return gems;
}

// Uniques: one [[ ... ]] block per item, name on the first line, base on the second.
export function parseUniques(lua) {
  const out = [];
  for (const m of lua.matchAll(/\[\[\s*\n([\s\S]*?)\]\]/g)) {
    const lines = m[1].split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length >= 2 && !/^(Rarity|Item Class):/.test(lines[0])) out.push({ name: lines[0], base: lines[1] });
  }
  return out;
}

export function summarizePobData({ questRewards, worldAreas, gems, uniqueFiles }, { now = new Date() } = {}) {
  const uniquesByBase = {};
  for (const lua of uniqueFiles) {
    for (const u of parseUniques(lua)) {
      const list = (uniquesByBase[u.base] ??= []);
      if (!list.includes(u.name)) list.push(u.name);
    }
  }
  return {
    generatedAt: now.toISOString(),
    source: "Path of Building (PoE2)",
    questRewards: parseQuestRewards(questRewards),
    areas: parseWorldAreas(worldAreas),
    gems: parseGems(gems),
    gemIds: parseGemIds(gems),
    uniquesByBase,
  };
}

export function validatePobData(d) {
  if (!d) return "missing";
  if ((d.questRewards?.length ?? 0) < 10) return "too few quest rewards";
  if (Object.keys(d.areas ?? {}).length < 50) return "too few areas";
  if (Object.keys(d.gems ?? {}).length < 100) return "too few gems";
  if (Object.keys(d.uniquesByBase ?? {}).length < 20) return "too few uniques";
  return null;
}
