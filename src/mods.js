// Item modifier tiers, from Path of Building (PoE2)'s ModItem.lua (game data
// (c) Grinding Gear Games). Used to rate the modifiers on a copied item: which
// tier each one is, the range for that tier, how well it rolled, and whether it
// matters for the player's build.

export const MODS_FILE = "data/mods.json";

// "Adds (1-5) to (62-89) Lightning Damage" -> "adds # to # lightning damage"
export function template(line) {
  return String(line)
    .replace(/\([-+]?\d+(?:\.\d+)?-[-+]?\d+(?:\.\d+)?\)/g, "#")
    .replace(/[-+]?\d+(?:\.\d+)?/g, "#")
    .replace(/\+#/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

// Ranges in a mod text, in order: "(5-8)" -> [5, 8]; a fixed number -> [n, n].
function ranges(line) {
  const out = [];
  for (const m of String(line).matchAll(/\(([-+]?\d+(?:\.\d+)?)-([-+]?\d+(?:\.\d+)?)\)|([-+]?\d+(?:\.\d+)?)/g)) {
    if (m[1] !== undefined) out.push([Number(m[1]), Number(m[2])]);
    else out.push([Number(m[3]), Number(m[3])]);
  }
  return out;
}

// Numbers on a copied mod line. Advanced copies (Ctrl+Alt+C) show the range
// after each value, "5(1-5)"; those ranges are dropped.
export function values(line) {
  const clean = String(line).replace(/(?<=\d)\([-+]?\d+(?:\.\d+)?-[-+]?\d+(?:\.\d+)?\)/g, "");
  return [...clean.matchAll(/[-+]?\d+(?:\.\d+)?/g)].map((m) => Math.abs(Number(m[0])));
}

export function parseModItem(lua) {
  const mods = [];
  for (const m of lua.matchAll(/^\t\["([^"]+)"\] = \{(.*)\},$/gm)) {
    const [, id, b] = m;
    const type = /type = "(\w+)"/.exec(b)?.[1];
    if (type !== "Prefix" && type !== "Suffix") continue;
    const head = b.split(/statOrder\s*=/)[0];
    const lines = [...head.matchAll(/(?:^|,)\s*"((?:[^"\\]|\\.)*)"/g)].map((x) => x[1]).filter((t) => t !== type && !/^(Prefix|Suffix)$/.test(t));
    const affix = /affix = "([^"]*)"/.exec(b)?.[1] ?? "";
    const texts = lines.filter((t) => t !== affix);
    if (!texts.length) continue;
    const keys = [...(/weightKey = \{([^}]*)\}/.exec(b)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    const vals = [...(/weightVal = \{([^}]*)\}/.exec(b)?.[1] ?? "").matchAll(/-?\d+/g)].map((x) => Number(x[0]));
    mods.push({
      id,
      type: type === "Prefix" ? "P" : "S",
      affix,
      group: /group = "([^"]+)"/.exec(b)?.[1] ?? id,
      level: Number(/level = (\d+)/.exec(b)?.[1] ?? 1),
      texts,
      weights: keys.map((k, i) => [k, vals[i] ?? 0]),
      tags: [...(/modTags = \{([^}]*)\}/.exec(b)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((x) => x[1]),
    });
  }
  return mods;
}

// Compact form for data/mods.json.
export function summarizeMods(lua, { now = new Date() } = {}) {
  const mods = parseModItem(lua).map((m) => ({
    g: m.group,
    p: m.type,
    a: m.affix,
    l: m.level,
    t: m.texts,
    w: m.weights.filter(([, v]) => v > 0).length === m.weights.filter(([k]) => k !== "default").length
      ? m.weights.filter(([k]) => k !== "default").map(([k]) => k)
      : m.weights,
    tg: m.tags,
  }));
  return { generatedAt: now.toISOString(), source: "Path of Building (PoE2)", mods };
}

export function validateMods(d) {
  if (!Array.isArray(d?.mods)) return "mods missing";
  if (d.mods.length < 500) return `only ${d.mods.length} mods`;
  return null;
}

// The item-type tags the game uses for spawn weights, for a copied item.
const CLASS_TAGS = {
  Daggers: ["dagger", "weapon", "one_hand_weapon"],
  Claws: ["claw", "weapon", "one_hand_weapon"],
  "One Hand Swords": ["sword", "weapon", "one_hand_weapon"],
  "Two Hand Swords": ["sword", "weapon", "two_hand_weapon"],
  "One Hand Axes": ["axe", "weapon", "one_hand_weapon"],
  "Two Hand Axes": ["axe", "weapon", "two_hand_weapon"],
  "One Hand Maces": ["mace", "weapon", "one_hand_weapon"],
  "Two Hand Maces": ["mace", "weapon", "two_hand_weapon"],
  Flails: ["flail", "weapon", "one_hand_weapon"],
  Spears: ["spear", "weapon", "one_hand_weapon"],
  Quarterstaves: ["warstaff", "weapon", "two_hand_weapon"],
  Bows: ["bow", "weapon", "two_hand_weapon", "ranged"],
  Crossbows: ["crossbow", "weapon", "two_hand_weapon", "ranged"],
  Talismans: ["talisman", "weapon", "two_hand_weapon"],
  Wands: ["wand", "weapon", "one_hand_weapon"],
  Sceptres: ["sceptre", "weapon", "one_hand_weapon"],
  Staves: ["staff", "weapon", "two_hand_weapon"],
  Traps: ["trap"],
  Quivers: ["quiver"],
  Foci: ["focus"],
  Shields: ["shield"],
  Bucklers: ["shield"],
  "Body Armours": ["body_armour"],
  Helmets: ["helmet"],
  Gloves: ["gloves"],
  Boots: ["boots"],
  Rings: ["ring"],
  Amulets: ["amulet"],
  Belts: ["belt"],
};

export function itemTags(item) {
  const tags = [...(CLASS_TAGS[item.itemClass] ?? [])];
  const armourish = ["Body Armours", "Helmets", "Gloves", "Boots", "Shields", "Bucklers", "Foci"].includes(item.itemClass);
  if (armourish) {
    const attrs = [item.armour > 0 && "str", item.evasion > 0 && "dex", item.energyShield > 0 && "int"].filter(Boolean);
    if (attrs.length) {
      tags.push(`${attrs.join("_")}_armour`);
      if (["Shields", "Bucklers"].includes(item.itemClass)) tags.push(`${attrs.join("_")}_shield`);
    }
    if (item.itemClass !== "Foci") tags.push("armour");
  }
  return tags;
}

// Spawn weight for an item: the first weight key the item has decides (like
// the game). Short lists are "any of these" with the default left at 0.
function canRoll(mod, tags) {
  const w = mod.w ?? [];
  if (w.length && typeof w[0] === "string") return w.some((k) => tags.includes(k));
  for (const [k, v] of w) {
    if (k === "default" || tags.includes(k)) return v > 0;
  }
  return false;
}

let indexCache = null;
function index(data) {
  if (indexCache?.data === data) return indexCache.map;
  const map = new Map();
  for (const m of data?.mods ?? []) {
    m.t.forEach((text, i) => {
      const key = template(text);
      (map.get(key) ?? map.set(key, []).get(key)).push({ mod: m, line: i, ranges: ranges(text) });
    });
  }
  indexCache = { data, map };
  return map;
}

// Which build cares about which stats. Defences and life/resistances matter
// to everyone; damage depends on how the build attacks.
const CASTER_WEAPONS = ["Wands", "Staves", "Sceptres", "Foci"];
export function buildInterests(build) {
  const tags = new Set(["life", "resistance", "elemental_resistance", "speed_movement"]);
  for (const d of build?.defences ?? []) tags.add({ armour: "armour", evasion: "evasion", energyShield: "energy_shield" }[d]);
  const caster = (build?.weaponClasses ?? []).some((w) => CASTER_WEAPONS.includes(w));
  const attacker = (build?.weaponClasses ?? []).some((w) => !CASTER_WEAPONS.includes(w));
  if (attacker) ["attack", "physical_damage", "critical", "speed"].forEach((t) => tags.add(t));
  if (caster) ["caster", "caster_damage", "critical"].forEach((t) => tags.add(t));
  return tags;
}

// Rates each modifier line of a copied item. Returns one entry per line that
// matched a known modifier.
export function rateMods(item, data, { build = null, guideMods = [] } = {}) {
  if (validateMods(data)) return [];
  const map = index(data);
  const tags = itemTags(item);
  const interests = buildInterests(build);
  const wanted = new Set(guideMods.map(template));
  const out = [];

  const strip = (l) => l.replace(/\s*\((crafted|augmented)\)\s*$/i, "").replace(/(?<=\d)\([-+]?\d+(?:\.\d+)?-[-+]?\d+(?:\.\d+)?\)/g, "");
  const itemKeys = new Set((item.mods ?? []).map((l) => template(strip(l))));

  for (const line of item.mods ?? []) {
    if (/\((implicit|rune|enchant|desecrated|fractured)\)\s*$/i.test(line)) continue;
    // Copied lines: drop "(crafted)" notes and the "(1-5)" ranges that advanced
    // copies put after each value, then match the wording.
    const plain = strip(line);
    const key = template(plain);
    const candidates = (map.get(key) ?? []).filter((c) => canRoll(c.mod, tags));
    if (!candidates.length) continue;
    const v = values(line);
    // The tier whose ranges hold the values; else the closest one.
    const fits = (c) => c.ranges.every(([lo, hi], i) => v[i] === undefined || (v[i] >= Math.min(lo, hi) - 0.001 && v[i] <= Math.max(lo, hi) + 0.001));
    // Prefer a tier whose values fit; among those, a hybrid modifier whose
    // other lines are also on the item; then the closest range.
    const partners = (c) => c.mod.t.filter((t, i) => i !== c.line && itemKeys.has(template(t))).length;
    const lonely = (c) => (c.mod.t.length > 1 && partners(c) < c.mod.t.length - 1 ? 1 : 0);
    const distance = (c) => Math.abs((c.ranges.at(-1)?.[1] ?? 0) - (v.at(-1) ?? 0));
    const hit = [...candidates].sort((a, b) => (fits(b) ? 1 : 0) - (fits(a) ? 1 : 0) || lonely(a) - lonely(b) || partners(b) - partners(a) || distance(a) - distance(b))[0];

    // Tier: rank within the mod's group among tiers this item can roll,
    // highest level first (T1 is the best).
    const tiers = (data.mods ?? [])
      .filter((m) => m.g === hit.mod.g && m.p === hit.mod.p && canRoll(m, tags))
      .sort((a, b) => b.l - a.l);
    const tier = tiers.indexOf(hit.mod) + 1 || null;

    // Roll: how far up its tier's range each value is.
    const rolls = hit.ranges
      .map(([lo, hi], i) => (v[i] === undefined || hi === lo ? null : (Math.abs(v[i]) - Math.min(lo, hi)) / Math.abs(hi - lo)))
      .filter((r) => r !== null);
    const roll = rolls.length ? Math.max(0, Math.min(1, rolls.reduce((a, b) => a + b, 0) / rolls.length)) : null;

    const quality = tier && tiers.length ? (tier <= Math.max(1, Math.ceil(tiers.length * 0.25)) ? "great" : tier <= Math.ceil(tiers.length * 0.6) ? "good" : "low") : "good";
    const forGuide = wanted.has(key);
    const filler = /light radius|stun threshold|rarity of items|thorns/i.test(line);
    const forBuild = forGuide || (!filler && hit.mod.tg.some((t) => interests.has(t)));
    out.push({
      line,
      kind: hit.mod.p === "P" ? "prefix" : "suffix",
      tier,
      tiers: tiers.length,
      range: hit.ranges.map(([lo, hi]) => (lo === hi ? `${lo}` : `${lo}-${hi}`)).join(" / "),
      best: tiers[0] ? tiers[0].t[hit.line] : null,
      bestLevel: tiers[0]?.l ?? null,
      level: hit.mod.l,
      roll,
      quality,
      forBuild,
      forGuide,
    });
  }
  return out;
}

// A one-line verdict for the rating, e.g. "2 top-tier mods, 3 for your build".
export function ratingSummary(rated) {
  if (!rated.length) return null;
  const great = rated.filter((r) => r.quality === "great").length;
  const build = rated.filter((r) => r.forBuild).length;
  const parts = [];
  parts.push(great ? `${great} top-tier mod${great === 1 ? "" : "s"}` : "no top-tier mods");
  parts.push(`${build} of ${rated.length} useful for your build`);
  return parts.join(", ");
}

// The best tier of a modifier wording, for the guide's cheat sheet: e.g.
// "+(85-99) to maximum Life" -> best "+(100-119) to maximum Life" at level 54.
export function bestTierFor(line, data, itemClass = null) {
  if (validateMods(data)) return null;
  const key = template(String(line).replace(/(?<=\d)\([-+]?\d+(?:\.\d+)?-[-+]?\d+(?:\.\d+)?\)/g, ""));
  const tags = itemClass ? itemTags({ itemClass }) : null;
  const list = (index(data).get(key) ?? []).filter((c) => !tags || canRoll(c.mod, tags));
  if (!list.length) return null;
  const best = list.reduce((a, b) => (b.mod.l > a.mod.l ? b : a));
  return { text: best.mod.t[best.line], level: best.mod.l, kind: best.mod.p === "P" ? "prefix" : "suffix" };
}
