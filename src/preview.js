// A small loot filter evaluator, so the app can show how drops will look
// without opening the game. It understands the subset of filter syntax that
// this app writes. Like the game, the first matching block wins.

const NUMERIC = new Set([
  "AreaLevel", "ItemLevel", "Quality", "Sockets", "BaseArmour", "BaseEvasion", "BaseEnergyShield", "StackSize",
]);
const RARITIES = ["Normal", "Magic", "Rare", "Unique"];

function splitValues(rest) {
  const values = [];
  for (const m of rest.matchAll(/"([^"]*)"|(\S+)/g)) values.push(m[1] ?? m[2]);
  return values;
}

export function parseFilter(text) {
  const blocks = [];
  let current = null;
  let comment = "";
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      comment = line.slice(1).trim();
      continue;
    }
    if (line === "Show" || line === "Hide") {
      current = { show: line === "Show", comment, conditions: [], actions: {} };
      blocks.push(current);
      continue;
    }
    if (!current) continue;
    const m = /^(\w+)\s*(==|>=|<=|!=|>|<|=)?\s*(.*)$/.exec(line);
    if (!m) continue;
    const [, key, op, rest] = m;
    if (key.startsWith("Set") || key.startsWith("Play") || key === "MinimapIcon") {
      current.actions[key] = splitValues(rest ? `${op ?? ""}${rest}` : "");
    } else {
      current.conditions.push({ key, op: op ?? "=", values: splitValues(rest) });
    }
  }
  return blocks;
}

function compare(a, op, b) {
  switch (op) {
    case ">": return a > b;
    case ">=": return a >= b;
    case "<": return a < b;
    case "<=": return a <= b;
    case "!=": return a !== b;
    default: return a === b;
  }
}

function conditionMatches(item, { key, op, values }) {
  if (NUMERIC.has(key)) return compare(Number(item[key] ?? 0), op, Number(values[0]));
  if (key === "Rarity") {
    if (["=", "=="].includes(op) && values.every((v) => RARITIES.includes(v))) return values.includes(item.Rarity);
    return compare(RARITIES.indexOf(item.Rarity), op, RARITIES.indexOf(values[0]));
  }
  if (key === "Class" || key === "BaseType") {
    const actual = item[key] ?? "";
    // "==" is an exact match; a plain condition matches part of the name.
    return op === "=="
      ? values.includes(actual)
      : values.some((v) => actual.toLowerCase().includes(v.toLowerCase()));
  }
  return true; // conditions this app never writes don't block a match
}

// Returns how the first matching block shows the item.
export function evaluate(blocks, item) {
  for (const block of blocks) {
    if (block.conditions.every((c) => conditionMatches(item, c))) {
      return { shown: block.show, comment: block.comment, style: styleFor(block.actions) };
    }
  }
  return { shown: true, comment: "No rule (game default)", style: styleFor({}) };
}

const rgba = (v) => (v ? `rgba(${v[0]}, ${v[1]}, ${v[2]}, ${(Number(v[3] ?? 255) / 255).toFixed(2)})` : null);

function styleFor(a) {
  return {
    text: rgba(a.SetTextColor),
    background: rgba(a.SetBackgroundColor),
    border: rgba(a.SetBorderColor),
    fontSize: Number(a.SetFontSize?.[0]) || 32,
    sound: a.PlayAlertSound ? Number(a.PlayAlertSound[0]) : null,
    beam: a.PlayEffect?.[0] ?? null,
    icon: a.MinimapIcon ? { size: Number(a.MinimapIcon[0]), colour: a.MinimapIcon[1], shape: a.MinimapIcon[2] } : null,
  };
}

// The game's default label colours by rarity, used when a rule sets no text colour.
export const RARITY_TEXT = {
  Normal: "rgba(200, 200, 200, 1)",
  Magic: "rgba(136, 136, 255, 1)",
  Rare: "rgba(255, 255, 119, 1)",
  Unique: "rgba(175, 96, 37, 1)",
};

// A spread of typical drops to preview, tailored to the build.
export function sampleDrops(build, { areaLevel, bases = {}, prices = null } = {}) {
  const own = build.weaponClasses?.[0] ?? "Daggers";
  const chase = build.highlightBaseTypes?.[0];
  // A base of your weapon type that isn't a chase base, so the preview shows
  // both how ordinary weapons look and how chase bases look.
  const ownBase =
    [...(bases[own] ?? [])].reverse().find((b) => !build.highlightBaseTypes?.includes(b.name))?.name ??
    own.replace(/s$/, "");
  const otherClass = ["Two Hand Maces", "Bows", "Wands", "Crossbows", "Spears"].find(
    (c) => !build.weaponClasses?.includes(c),
  );
  const otherBase = bases[otherClass]?.[2]?.name ?? otherClass.replace(/s$/, "");
  const ilvl = Math.max(1, areaLevel);
  const pricey = prices?.currency?.[0]?.name;
  const priceyUnique = prices?.uniqueBases?.[0];

  const items = [
    { label: "Unique", Rarity: "Unique", Class: "Body Armours", BaseType: "Unique body armour" },
    priceyUnique && {
      label: `Unique (${priceyUnique.names?.[0] ?? "valuable"})`,
      Rarity: "Unique",
      Class: priceyUnique.class ?? "Rings",
      BaseType: priceyUnique.baseType,
    },
    pricey && { label: pricey, Rarity: "Normal", Class: "Stackable Currency", BaseType: pricey },
    { label: "Exalted Orb", Rarity: "Normal", Class: "Stackable Currency", BaseType: "Exalted Orb" },
    chase && { label: `Rare ${chase} (chase base)`, Rarity: "Rare", Class: own, BaseType: chase },
    { label: `Rare ${ownBase}`, Rarity: "Rare", Class: own, BaseType: ownBase },
    { label: `Magic ${ownBase}`, Rarity: "Magic", Class: own, BaseType: ownBase },
    { label: `Normal ${ownBase}`, Rarity: "Normal", Class: own, BaseType: ownBase, ItemLevel: Math.max(ilvl, 82) },
    { label: "Rare ring", Rarity: "Rare", Class: "Rings", BaseType: "Ring" },
    { label: "Rare evasion gloves", Rarity: "Rare", Class: "Gloves", BaseType: "Gloves", BaseEvasion: 40 },
    { label: "Rare armour helmet", Rarity: "Rare", Class: "Helmets", BaseType: "Helmet", BaseArmour: 60 },
    { label: `Rare ${otherBase}`, Rarity: "Rare", Class: otherClass, BaseType: otherBase },
    { label: `Magic ${otherBase}`, Rarity: "Magic", Class: otherClass, BaseType: otherBase },
    { label: "Normal boots, 12% quality", Rarity: "Normal", Class: "Boots", BaseType: "Boots", Quality: 12 },
    { label: "Normal armour boots", Rarity: "Normal", Class: "Boots", BaseType: "Boots", BaseArmour: 30 },
    { label: "Waystone", Rarity: "Normal", Class: "Waystones", BaseType: "Waystone" },
    { label: "Uncut skill gem", Rarity: "Normal", Class: "Uncut Skill Gems", BaseType: "Uncut Skill Gem" },
  ].filter(Boolean);

  return items.map((i) => ({ ItemLevel: ilvl, AreaLevel: areaLevel, ...i }));
}

export function previewDrops(filterText, items) {
  const blocks = parseFilter(filterText);
  return items.map((item) => ({ item, ...evaluate(blocks, item) }));
}
