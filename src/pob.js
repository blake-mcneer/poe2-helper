// Imports a build from a Path of Building (PoE2) code or a link from a site
// that hosts them. Build guides on Maxroll, pob.codes and pobb.in all share
// builds this way. A code is base64 (URL-safe) of zlib-compressed XML.

import { inflateSync } from "node:zlib";
import { CLASSES, DEFENCES, defaultBuild } from "./profiles.js";

// Same sites and download addresses Path of Building itself uses.
const SITES = [
  { name: "Maxroll", match: /maxroll\.gg\/poe2\/pob\/([\w-]+)/, download: (id) => `https://maxroll.gg/poe2/api/pob/${id}` },
  { name: "pob.codes", match: /pob\.codes\/b\/([\w-]+)/, download: (id) => `https://api.pob.codes/${id}/raw` },
  { name: "pobb.in", match: /pobb\.in\/([\w-]+)/, download: (id) => `https://pobb.in/pob/${id}` },
];

// For a build link, returns { site, url } to download the code from.
export function linkToDownload(text) {
  const t = String(text ?? "").trim();
  if (!/^https?:\/\//i.test(t)) return null;
  for (const s of SITES) {
    const m = s.match.exec(t);
    if (m) return { site: s.name, url: s.download(m[1]) };
  }
  return null;
}

export const SUPPORTED_SITES = SITES.map((s) => s.name);

export function decodePobCode(code) {
  const clean = String(code ?? "").trim().replace(/\s+/g, "");
  if (clean.length < 20) throw new Error("That doesn't look like a Path of Building code.");
  let xml;
  try {
    xml = inflateSync(Buffer.from(clean.replace(/-/g, "+").replace(/_/g, "/"), "base64")).toString("utf8");
  } catch {
    throw new Error("Couldn't read that Path of Building code. Make sure you copied all of it.");
  }
  if (!xml.includes("<PathOfBuilding")) throw new Error("That code isn't a Path of Building build.");
  return xml;
}

const unescape = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&");

function attrs(tag) {
  const out = {};
  for (const m of tag.matchAll(/(\w+)="([^"]*)"/g)) out[m[1]] = unescape(m[2]);
  return out;
}

// Pulls what the filter needs out of the build XML.
export function parsePobXml(xml) {
  const buildTag = /<Build\b[^>]*>/.exec(xml)?.[0] ?? "";
  const b = attrs(buildTag);

  const items = new Map();
  for (const m of xml.matchAll(/<Item\b([^>]*)>([\s\S]*?)<\/Item>/g)) {
    const { id } = attrs(m[1]);
    const lines = unescape(m[2])
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const rarity = (/^Rarity: (\w+)/.exec(lines[0] ?? "")?.[1] ?? "").toUpperCase();
    const named = rarity === "RARE" || rarity === "UNIQUE";
    items.set(id, {
      rarity,
      title: named ? lines[1] : null,
      base: named ? lines[2] : lines[1],
      defences: lines
        .map((l) => /^(Armour|Evasion|Energy ?Shield): *\d+/i.exec(l)?.[1])
        .filter(Boolean)
        .map((d) => d.toLowerCase().replace(/\s/g, "")),
    });
  }

  // Equipped items: slots in the first item set (the build's main gear).
  const firstSet = /<ItemSet\b[\s\S]*?<\/ItemSet>/.exec(xml)?.[0] ?? xml;
  const equipped = [];
  for (const m of firstSet.matchAll(/<Slot\b([^>]*)\/?>/g)) {
    const { name, itemId } = attrs(m[1]);
    const item = items.get(itemId);
    if (item && itemId !== "0") equipped.push({ slot: name, ...item });
  }

  return {
    className: b.className ?? null,
    ascendancy: b.ascendClassName && b.ascendClassName !== "None" ? b.ascendClassName : null,
    level: Number(b.level) || null,
    equipped,
  };
}

// Finds the filter item class for a base name using the wiki data. Magic
// items carry affixes around the base name, so fall back to the longest
// base name contained in the text.
export function classForBase(base, basesByClass) {
  let best = null;
  for (const [cls, list] of Object.entries(basesByClass ?? {})) {
    for (const b of list) {
      if (b.name === base) return cls;
      if (base.includes(b.name) && (!best || b.name.length > best.len)) best = { cls, len: b.name.length };
    }
  }
  return best?.cls ?? null;
}

// Turns a parsed Path of Building build into this app's build settings.
export function pobToBuild(pob, { basesByClass = {}, strictness = "regular" } = {}) {
  if (!CLASSES[pob.className]) {
    throw new Error(`This build is for "${pob.className ?? "unknown"}", which the app doesn't know yet.`);
  }
  const build = defaultBuild(pob.className);
  build.strictness = strictness;
  if (pob.ascendancy && CLASSES[pob.className].ascendancies.includes(pob.ascendancy)) {
    build.ascendancy = pob.ascendancy;
  }

  const weapons = pob.equipped.filter((i) => /^Weapon/.test(i.slot) && !/Swap/i.test(i.slot));
  const weaponClasses = [...new Set(weapons.map((i) => classForBase(i.base, basesByClass)).filter(Boolean))];
  if (weaponClasses.length) build.weaponClasses = weaponClasses;

  const armour = pob.equipped.filter((i) => /Body Armour|Helmet|Gloves|Boots/.test(i.slot));
  const defences = [...new Set(armour.flatMap((i) => i.defences))]
    .map((d) => (d === "energyshield" ? "energyShield" : d))
    .filter((d) => DEFENCES[d]);
  if (defences.length) build.defences = defences;

  // The build's weapon bases are worth calling out when they drop.
  build.highlightBaseTypes = [
    ...new Set(weapons.filter((i) => i.rarity !== "UNIQUE" && i.base).map((i) => i.base)),
  ].filter((b) => !basesByClass || Object.values(basesByClass).some((l) => l.some((x) => x.name === b)));

  return build;
}
