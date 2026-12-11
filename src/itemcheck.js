// Reads the text the game copies when you press Ctrl+C on an item, and says
// what it means for your build. Copying an item is the player's own action;
// the app only reads the clipboard.

import { statKey } from "./guide.js";
import { phaseForLevel } from "./profiles.js";
import { formatPrice, formatRange } from "./prices.js";
import { rateMods, ratingSummary } from "./mods.js";

// Clipboard text can carry a byte-order mark, zero-width characters or
// leading blank lines, and line endings vary; tidy that up first.
export function normalizeItemText(text) {
  return String(text ?? "")
    .replace(/^[\uFEFF\u200B\u200E\u200F\s]+/, "")
    .replace(/\r\n?/g, "\n");
}

export function looksLikeItem(text) {
  if (typeof text !== "string") return false;
  const head = normalizeItemText(text).slice(0, 400);
  return /^Item Class: *.+\n *Rarity: */m.test(head) || (/^Rarity: *\w+/.test(head) && head.includes("--------"));
}

export function parseItemText(text) {
  const sections = normalizeItemText(text)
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
export function checkItem(item, build, opts = {}) {
  const result = verdictFor(item, build, opts);
  // Modifier ratings for rares and magic items: tier, range, roll, build fit.
  if (opts.modsData && ["Rare", "Magic"].includes(item.rarity) && !item.unidentified) {
    const guideMods = (opts.guide?.gear ?? []).filter((g) => g.itemClass === item.itemClass).flatMap((g) => g.mods ?? []);
    const mods = rateMods(item, opts.modsData, { build, guideMods });
    if (mods.length) {
      result.mods = mods;
      result.ratingSummary = ratingSummary(mods);
    }
  }
  return result;
}

function verdictFor(item, build, { guide = null, prices = null, basesByClass = {}, uniquesByBase = null } = {}) {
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
    const ex = prices.exaltedDivines;
    const c = prices.currency?.find((x) => x.name === item.baseType);
    if (c?.divines !== null && c?.divines !== undefined) {
      const total = c.divines * item.stackSize;
      const each = item.stackSize > 1 ? ` (${item.stackSize} at ${formatPrice(c.divines, ex)} each)` : "";
      reasons.push(`Worth about ${formatPrice(total, ex)}${each}`);
      const range = Number.isFinite(c.low) && Number.isFinite(c.high) ? formatRange(c.low * item.stackSize, c.high * item.stackSize, ex) : null;
      if (range) reasons.push(range);
      if (total >= 1) return { verdict: "valuable", headline: `Valuable: about ${formatPrice(total, ex)}`, reasons };
      if (total >= 0.1) return { verdict: "sell", headline: `Worth about ${formatPrice(total, ex)}`, reasons };
    }
    if (item.rarity === "Unique") {
      const matches = (prices.uniques ?? []).filter((x) => x.name === item.name && x.divines !== null);
      if (matches.length) {
        const best = matches[0];
        const low = Math.min(...matches.map((m) => m.low ?? m.divines));
        const high = Math.max(...matches.map((m) => m.high ?? m.divines));
        reasons.push(`${item.name}: about ${formatPrice(best.divines, ex)}${matches.length > 1 ? " (depends on variant)" : ""}`);
        const range = formatRange(low, high, ex);
        if (range) reasons.push(range);
        const listed = matches.reduce((n, m) => n + m.listings, 0);
        if (listed < 10) reasons.push(`Only ${listed} listed, so the price is rough`);
        if (best.divines >= 0.5) return { verdict: "valuable", headline: `Valuable unique: about ${formatPrice(best.divines, ex)}`, reasons };
      } else {
        const u = prices.uniqueBases?.find((x) => x.baseType === base);
        if (u && u.divines !== null) {
          reasons.push(`No price yet for this unique; on this base they go up to ${formatPrice(u.divines, ex)} (${u.names[0]})`);
        }
      }
    }
  }

  // Unidentified unique: the game only shows the base, so list what it could be.
  if (item.rarity === "Unique" && item.unidentified && uniquesByBase?.[base]?.length) {
    const ex = prices?.exaltedDivines;
    const options = uniquesByBase[base].map((name) => {
      const p = prices?.uniques?.find((x) => x.name === name && x.divines !== null);
      return { name, divines: p?.divines ?? null };
    });
    options.sort((a, b) => (b.divines ?? -1) - (a.divines ?? -1));
    const list = options.slice(0, 4).map((o) => (o.divines !== null ? `${o.name} (${formatPrice(o.divines, ex)})` : o.name));
    const more = options.length > 4 ? ` and ${options.length - 4} more` : "";
    const top = options[0];
    return {
      verdict: top?.divines >= 0.5 ? "valuable" : "sell",
      headline: options.length === 1 ? `Unidentified: ${top.name}` : `Unidentified: one of ${options.length} uniques`,
      reasons: [`Could be ${list.join(", ")}${more}`, "Identify it to know which"],
    };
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
