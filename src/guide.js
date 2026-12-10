// Build guide: what a player should be working toward for an imported build.
// Gear targets per slot, passive tree goals per leveling stage, and gems.
// It comes from the build's Path of Building XML.

import { namedNodes } from "./tree.js";

// Item lines in a Path of Building build that describe the item rather
// than its modifiers.
const META = /^(Rarity|Unique ID|Item Level|LevelReq|Level|Quality|Sockets|Implicits|Rune|Spirit|Charm Slots|Base Type Id|Armour|Evasion|Energy ?Shield|Ward|Selected Variant|Selected Alt Variant|Has Alt Variant|Variant|League|Source|Upgrade|Radius|Limited to|Requires|Catalyst|Talisman Tier|Prefix|Suffix|Crafted|Corrupted|Mirrored|Fractured|Synthesised|Desecrated|Sanctified|Unidentified)\b/i;

// Turns a modifier into a comparable "stat key": numbers become #, tags go.
export function statKey(line) {
  return String(line)
    .replace(/\{[^}]*\}/g, "")
    .replace(/\([\d.\s-]+\)/g, "")
    .replace(/\s*\((implicit|rune|enchant|crafted|fractured|desecrated|augmented)\)\s*$/i, "")
    .replace(/[+-]?\d+(\.\d+)?/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function itemMods(lines) {
  return lines
    .slice(1)
    .filter((l) => !META.test(l))
    .map((l) => l.replace(/^(\{[^}]*\})+/, "").trim())
    .filter((l) => l && !/^-+$/.test(l));
}

const SLOT_ORDER = [
  "Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots",
  "Amulet", "Ring 1", "Ring 2", "Belt",
];

// Level number in a tree title like "Level 30", "lvl 60 - mapping" or "90".
function titleLevel(title) {
  const m = /(?:level|lvl|lv)?\s*(\d{1,3})/i.exec(title ?? "");
  const n = m ? Number(m[1]) : null;
  return n && n <= 100 ? n : null;
}

export function parseGuide(xml, { tree = null, basesByClass = {}, classForBase = () => null, className = null, ascendancy = null } = {}) {
  const unescape = (s) =>
    s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const attrs = (tag) => Object.fromEntries([...tag.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], unescape(m[2])]));

  // Items
  const items = new Map();
  for (const m of xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)) {
    const { id } = attrs(m[1]);
    const lines = unescape(m[2]).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const rarity = (/^Rarity: (\w+)/.exec(lines[0] ?? "")?.[1] ?? "").toUpperCase();
    const named = rarity === "RARE" || rarity === "UNIQUE";
    const base = named ? lines[2] : lines[1];
    items.set(id, {
      rarity,
      title: named ? lines[1] : null,
      base,
      itemClass: classForBase(base, basesByClass),
      mods: itemMods(named ? lines.slice(2) : lines.slice(1)).slice(0, 8),
    });
  }
  const firstSet = /<ItemSet\b[\s\S]*?<\/ItemSet>/.exec(xml)?.[0] ?? xml;
  const gear = [];
  for (const m of firstSet.matchAll(/<Slot\b([^>]*)\/?>/g)) {
    const { name, itemId } = attrs(m[1]);
    if (!name || /Swap|Flask|Charm|Abyssal|Socket/i.test(name)) continue;
    const item = items.get(itemId);
    if (item && itemId !== "0") gear.push({ slot: name, ...item });
  }
  gear.sort((a, b) => (SLOT_ORDER.indexOf(a.slot) + 99) % 99 - (SLOT_ORDER.indexOf(b.slot) + 99) % 99);

  // Passive tree specs (guides often have one per leveling stage)
  const activeSpec = Number(attrs(/<Tree\b[^>]*>/.exec(xml)?.[0] ?? "").activeSpec) || 1;
  const specs = [...xml.matchAll(/<Spec\b([^>]*)>/g)].map((m, i) => {
    const a = attrs(m[1]);
    const ids = (a.nodes ?? "").split(",").map((s) => s.trim()).filter(Boolean);
    return {
      title: a.title || `Tree ${i + 1}`,
      level: titleLevel(a.title),
      treeVersion: a.treeVersion ?? null,
      active: i + 1 === activeSpec,
      nodeCount: ids.length,
      nodes: namedNodes(tree, ids, { className, ascendancy }),
    };
  });

  // Gems, grouped by skill
  const skills = [];
  for (const m of xml.matchAll(/<Skill\b([^>]*)>([\s\S]*?)<\/Skill>/g)) {
    const s = attrs(m[1]);
    if (s.enabled === "false") continue;
    const gems = [...m[2].matchAll(/<Gem\b([^>]*)\/?>/g)]
      .map((g) => attrs(g[1]))
      .filter((g) => g.nameSpec && g.enabled !== "false")
      .map((g) => ({ name: g.nameSpec, support: /Support/i.test(g.gemId ?? g.skillId ?? "") }));
    if (gems.length) skills.push({ label: s.label || gems[0].name, gems });
  }

  return { gear, specs, skills };
}

// The tree spec to show for a character level: the highest stage at or below
// it, or the build's active tree when stages aren't labelled with levels.
export function specForLevel(specs, level) {
  if (!specs.length) return null;
  const leveled = specs.filter((s) => s.level !== null).sort((a, b) => a.level - b.level);
  if (leveled.length >= 2) {
    return [...leveled].reverse().find((s) => s.level <= level) ?? leveled[0];
  }
  return specs.find((s) => s.active) ?? specs.at(-1);
}
