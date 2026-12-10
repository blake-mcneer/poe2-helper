// Reads the text the game copies when you press Ctrl+C on an item, and says
// what it means for your build. Copying an item is the player's own action;
// the app only reads the clipboard.

import { statKey } from "./guide.js";
import { phaseForLevel } from "./profiles.js";

export function looksLikeItem(text) {
  return typeof text === "string" && /^Item Class: .+\r?\nRarity: /m.test(text.slice(0, 200));
}

export function parseItemText(text) {
  const sections = text
    .replace(/\r/g, "")
    .split(/\n-{4,}\n/)
    .map((s) => s.split("\n").map((l) => l.trim()).filter(Boolean));
  const head = sections[0] ?? [];
  const get = (re) => {
    for (const sec of sections) for (const l of sec) {
      const m = re.exec(l);
      if (m) return m;
    }
    return null;
  };
  const itemClass = /^Item Class: (.+)$/.exec(head[0] ?? "")?.[1] ?? null;
  const rarity = /^Rarity: (.+)$/.exec(head[1] ?? "")?.[1] ?? null;
  const names = head.slice(2);
  const num = (m) => (m ? Number(m[1]) : 0);

  // Modifier sections: everything after the item level, minus notes.
  const ilvlIndex = sections.findIndex((s) => s.some((l) => /^Item Level:/.test(l)));
  const mods = sections
    .slice(ilvlIndex + 1)
    .flat()
    .filter((l) => !/^\{/.test(l) && !/^(Corrupted|Unidentified|Mirrored|Note:|Place into|Right click|Can be|Sockets:|Requires|Stack Size)/.test(l))
    .filter((l) => !/^".*"$/.test(l)); // flavour text

  return {
    itemClass,
    rarity,
    name: names.length > 1 ? names[0] : null,
    baseType: names.at(-1)?.replace(/^Superior /, "") ?? null,
    itemLevel: num(get(/^Item Level: (\d+)/)),
    quality: num(get(/^Quality: \+?(\d+)%/)),
    sockets: (get(/^Sockets: (.+)$/)?.[1].match(/S/g) ?? []).length,
    armour: num(get(/^Armour: (\d+)/)),
    evasion: num(get(/^Evasion Rating: (\d+)/)),
    energyShield: num(get(/^Energy Shield: (\d+)/)),
    stackSize: num(get(/^Stack Size: (\d+)/)) || 1,
    corrupted: sections.flat().includes("Corrupted"),
    unidentified: sections.flat().includes("Unidentified"),
    mods,
  };
}

// For magic items the copied name includes affixes; find the base in the
// wiki data (longest base name the item name contains).
function resolveBase(item, basesByClass) {
  if (item.rarity !== "Magic") return item.baseType;
  const list = basesByClass?.[item.itemClass] ?? [];
  let best = null;
  for (const b of list) if (item.baseType.includes(b.name) && (!best || b.name.length > best.length)) best = b.name;
  return best ?? item.baseType;
}

const fmt = (d) => String(d >= 10 ? Math.round(d) : d >= 1 ? Number(d.toFixed(1)) : Number(d.toFixed(2)));

// Returns { verdict, headline, reasons[] }.
// verdict: "valuable" | "upgrade" | "build" | "sell" | "salvage" | "craft" | "skip"
export function checkItem(item, build, { guide = null, prices = null, basesByClass = {} } = {}) {
  const reasons = [];
  const base = resolveBase(item, basesByClass);
  const ownWeapon = build.weaponClasses?.includes(item.itemClass);
  const armourClass = ["Body Armours", "Helmets", "Gloves", "Boots", "Shields", "Bucklers", "Foci"].includes(item.itemClass);
  const defences = build.defences ?? [];
  const matchesDefences =
    armourClass &&
    ((defences.includes("armour") && item.armour > 0) ||
      (defences.includes("evasion") && item.evasion > 0) ||
      (defences.includes("energyShield") && item.energyShield > 0));
  const isChase = build.highlightBaseTypes?.includes(base);
  const phase = phaseForLevel(build.characterLevel);

  // 1. Price
  if (prices) {
    const c = prices.currency?.find((x) => x.name === item.baseType);
    if (c?.divines !== null && c?.divines !== undefined) {
      const total = c.divines * item.stackSize;
      reasons.push(`Worth about ${fmt(total)} divine${total === 1 ? "" : "s"}${item.stackSize > 1 ? ` (${item.stackSize} at ${fmt(c.divines)})` : ""}`);
      if (total >= 1) return { verdict: "valuable", headline: "Valuable: keep or sell", reasons };
    }
    if (item.rarity === "Unique") {
      const u = prices.uniqueBases?.find((x) => x.baseType === base);
      const exact = u?.names?.includes(item.name);
      if (u && u.divines !== null) {
        reasons.push(
          exact && u.names[0] === item.name
            ? `${item.name}: about ${fmt(u.divines)} divines`
            : `Uniques on this base go up to ${fmt(u.divines)} divines (${u.names[0]})`,
        );
        if (exact && u.names[0] === item.name && u.divines >= 0.5) {
          return { verdict: "valuable", headline: "Valuable unique", reasons };
        }
      }
    }
  }

  // 2. Build guide gear targets
  if (guide?.gear?.length && ["Rare", "Unique"].includes(item.rarity)) {
    const targets = guide.gear.filter((g) => g.itemClass === item.itemClass || (g.base && g.base === base));
    for (const t of targets) {
      if (t.rarity === "UNIQUE" && item.rarity === "Unique" && t.title === item.name) {
        return { verdict: "upgrade", headline: `Build item: ${t.title}`, reasons: [`Your build wears this in ${t.slot}`, ...reasons] };
      }
      if (t.rarity === "RARE" && item.rarity === "Rare") {
        const want = new Set(t.mods.map(statKey));
        const have = item.mods.map(statKey).filter((k) => want.has(k));
        const sameBase = t.base === base;
        if (have.length || sameBase) {
          const parts = [];
          if (sameBase) parts.push("the build's base");
          if (want.size) parts.push(`${have.length} of ${want.size} target mods`);
          reasons.unshift(`${t.slot}: ${parts.join(", ")}`);
          for (const k of have.slice(0, 3)) reasons.push(`Has: ${item.mods.find((m) => statKey(m) === k)}`);
          if (have.length >= Math.max(2, Math.ceil(want.size / 2))) {
            return { verdict: "upgrade", headline: `Possible ${t.slot} upgrade`, reasons };
          }
        }
      }
    }
  }

  // 3. Build fit
  if (ownWeapon && ["Rare", "Unique"].includes(item.rarity)) {
    return { verdict: "build", headline: `${item.itemClass}: your weapon type`, reasons: [isChase ? "Chase base" : `Base: ${base}`, ...reasons] };
  }
  if (isChase) return { verdict: "build", headline: "Chase base", reasons: [`${base} is on your list`, ...reasons] };
  if (matchesDefences && item.rarity === "Rare") {
    return { verdict: "build", headline: "Armour with your defences", reasons };
  }
  if (["Rings", "Amulets", "Belts"].includes(item.itemClass) && item.rarity === "Rare") {
    return { verdict: "sell", headline: "Rare jewellery: check it or sell it", reasons };
  }

  // 4. Crafting and salvage
  if (ownWeapon && ["Normal", "Magic"].includes(item.rarity) && item.itemLevel >= 79 && phase.id === "endgame") {
    return { verdict: "craft", headline: "Crafting base", reasons: [`Item level ${item.itemLevel} ${base}`, ...reasons] };
  }
  if (["Normal", "Magic"].includes(item.rarity) && (item.quality > 0 || item.sockets > 0)) {
    const what = [item.quality > 0 && `${item.quality}% quality: quality currency`, item.sockets > 0 && `${item.sockets} socket${item.sockets > 1 ? "s" : ""}: Artificer's shards`].filter(Boolean);
    return { verdict: "salvage", headline: "Salvage it", reasons: [...what, ...reasons] };
  }
  if (ownWeapon && phase.id !== "endgame") {
    return { verdict: "build", headline: "Your weapon type (leveling)", reasons: [`Compare damage with what you have`, ...reasons] };
  }

  if (reasons.length) return { verdict: "sell", headline: "Some value", reasons };
  return { verdict: "skip", headline: "Not for your build", reasons: [item.itemClass ? `${item.itemClass}` : "Unknown item"] };
}
