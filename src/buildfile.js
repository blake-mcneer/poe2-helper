// Reads the game's own Build Planner files (*.build), the format Grinding Gear
// Games documents for Path of Exile 2 and that guide sites offer as
// "Download Build File". The game reads them from
// Documents/My Games/Path of Exile 2/BuildPlanner, and so does this app.

import { namedNodes } from "./tree.js";
import { CLASSES, ITEM_CLASSES, defaultBuild } from "./profiles.js";

const SLOT_NAMES = {
  Weapon1: "Weapon 1", Offhand1: "Weapon 2", Weapon2: "Weapon 1 Swap", Offhand2: "Weapon 2 Swap",
  Helm1: "Helmet", BodyArmour1: "Body Armour", Gloves1: "Gloves", Boots1: "Boots",
  Amulet1: "Amulet", Ring1: "Ring 1", Ring2: "Ring 2", Belt1: "Belt",
};

export function looksLikeBuildFile(text) {
  const t = String(text ?? "").trim();
  if (!t.startsWith("{")) return false;
  try {
    const j = JSON.parse(t);
    return !!j && typeof j === "object" && typeof j.name === "string" && ("passives" in j || "skills" in j || "inventory_slots" in j);
  } catch {
    return false;
  }
}

// Removes the planner's markup tags (<b>, <red>, <rgb(1,2,3)> and their closers).
export function plainText(s) {
  return String(s ?? "").replace(/<\/?[a-z]+(\([^)]*\))?>/gi, "").replace(/[{}]/g, "").replace(/\s+/g, " ").trim();
}

const asId = (entry) => (typeof entry === "string" ? entry : entry?.id);
const startLevel = (entry) => {
  const li = typeof entry === "object" ? entry?.level_interval : null;
  if (Array.isArray(li)) return Number(li[0]) || 0;
  if (Number.isFinite(li)) return Number(li);
  return 0;
};

// "Metadata/Items/Gems/SkillGemLightningArrow" -> "Lightning Arrow" when the
// gem isn't in the data yet.
function gemNameFromId(id) {
  const last = String(id).split("/").pop().replace(/^(Skill|Support|Spirit)Gem/, "");
  return last.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z])([A-Z][a-z])/g, "$1 $2").trim();
}

const plural = (w) => ({ Staff: "Staves", Quarterstaff: "Quarterstaves", Focus: "Foci" })[w] ?? (w.endsWith("s") ? w : `${w}s`);

export function parseBuildFile(text, { tree = null, pobData = null } = {}) {
  let j;
  try {
    j = typeof text === "string" ? JSON.parse(text) : text;
  } catch {
    throw new Error("That build file isn't valid. Download it again.");
  }
  if (!j || typeof j.name !== "string") throw new Error("That file isn't a Path of Exile 2 build file.");

  // Class and ascendancy from the internal id ("Warrior1").
  const ascId = j.ascendancy ?? null;
  let className = tree?.ascendancyIds?.[ascId]?.className ?? null;
  let ascendancy = tree?.ascendancyIds?.[ascId]?.ascendancy ?? null;
  if (!className && ascId) {
    const m = /^([A-Za-z]+?)(\d+)$/.exec(ascId);
    if (m && CLASSES[m[1]]) {
      className = m[1];
      ascendancy = CLASSES[m[1]].ascendancies[Number(m[2]) - 1] ?? null;
    }
  }
  if (!className || !CLASSES[className]) {
    throw new Error(`This build file is for ascendancy "${ascId ?? "none"}", which the app doesn't know yet.`);
  }

  // Skills and supports.
  const gemName = (id) => pobData?.gemIds?.[id] ?? gemNameFromId(id);
  const skills = (j.skills ?? []).map((s) => {
    const gems = [{ name: gemName(asId(s)), support: false, note: plainText(s?.additional_text) || null, level: startLevel(s) }];
    for (const sup of s?.support_skills ?? []) {
      gems.push({ name: gemName(asId(sup)), support: true, note: plainText(sup?.additional_text) || null, level: startLevel(sup) });
    }
    return { label: gems[0].name, gems };
  });

  // Weapon types from what the skills need (e.g. Lightning Arrow needs a Bow).
  const needed = new Set();
  for (const s of skills) {
    const weapons = pobData?.gems?.[s.gems[0].name]?.weapons;
    for (const w of String(weapons ?? "").split(/,\s*/).filter(Boolean)) {
      if (ITEM_CLASSES[plural(w)]) needed.add(plural(w));
    }
  }

  // Gear: the format names slots and uniques; notes carry bases and stats.
  const gear = (j.inventory_slots ?? []).map((g) => ({
    slot: SLOT_NAMES[g.inventory_id] ?? g.inventory_id,
    rarity: g.unique_name ? "UNIQUE" : "RARE",
    title: g.unique_name ?? null,
    base: null,
    itemClass: null,
    mods: plainText(g.additional_text)
      .split(/\s*(?:[;•]|\s-\s|\.\s)\s*/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 6),
    level: startLevel(g),
  }));

  // Passives: one stage per starting level the file uses, each including
  // everything from earlier stages.
  const entries = (j.passives ?? []).map((p) => ({ id: tree?.stringIds?.[asId(p)] ?? null, level: startLevel(p), note: plainText(p?.additional_text) || null }));
  const known = entries.filter((e) => e.id !== null);
  const levels = [...new Set(known.map((e) => e.level))].sort((a, b) => a - b);
  const stages = levels.length > 1 ? levels : [levels[0] ?? 0];
  const specs = stages.map((lvl, i) => {
    const ids = known.filter((e) => e.level <= lvl).map((e) => String(e.id));
    return {
      title: stages.length > 1 ? `From level ${lvl}` : "Build file tree",
      level: stages.length > 1 ? lvl : null,
      treeVersion: null,
      active: i === stages.length - 1,
      nodeCount: ids.length,
      nodes: namedNodes(tree, ids, { className, ascendancy }),
    };
  });

  const build = defaultBuild(className);
  if (ascendancy && CLASSES[className].ascendancies.includes(ascendancy)) build.ascendancy = ascendancy;
  if (needed.size) build.weaponClasses = [...needed];

  return {
    build,
    guide: { gear, specs, skills },
    info: {
      name: j.name,
      author: j.author ?? null,
      link: j.link ?? null,
      unknownPassives: entries.length - known.length,
    },
  };
}

// Finds build links inside a guide page's HTML: Path of Building hosts and
// build file downloads. Returns the first useful one.
export function findLinksInPage(html) {
  const links = [];
  const re = /https?:\/\/[^\s"'<>\\)]+/g;
  for (const m of String(html ?? "").matchAll(re)) {
    const url = m[0].replace(/&amp;/g, "&");
    if (/maxroll\.gg\/poe2\/pob\/[\w-]+|pobb\.in\/[\w-]+|pob\.codes\/b\/[\w-]+|\.build(\?|$)/.test(url) && !links.includes(url)) links.push(url);
  }
  return links;
}
