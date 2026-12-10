// Game data (item classes and base items) refreshed from the community wiki.
// The app works without it, using the built-in names in profiles.js; when it
// has it, item classes the wiki knows about count as confirmed.

export const DATA_FILE = "data/game-data.json";
export const MIN_CLASSES = 10; // sanity check: a real data set has many more

// The wiki names item classes in the singular ("Dagger", "Staff"); loot
// filters use the plural ("Daggers", "Staves"). Already-plural names pass
// through unchanged, so this is safe to apply twice.
const PLURALS = { Staff: "Staves", Quarterstaff: "Quarterstaves", Focus: "Foci", Foci: "Foci" };
export function toFilterClass(name) {
  if (PLURALS[name]) return PLURALS[name];
  return name.endsWith("s") ? name : `${name}s`;
}

// Data keyed by filter class names, whichever form the file uses.
function filterView(data) {
  const bases = {};
  for (const [cls, list] of Object.entries(data.bases)) {
    (bases[toFilterClass(cls)] ??= []).push(...list);
  }
  return { classes: new Set(data.itemClasses.map(toFilterClass)), bases };
}

// Turns wiki rows ({ name, class, drop_level }) into the app's data shape,
// keyed by filter class names.
export function normalizeRows(rows, { source, now = new Date() } = {}) {
  const bases = {};
  for (const row of rows) {
    const raw = String(row.class ?? "").trim();
    const cls = raw && toFilterClass(raw);
    const name = String(row.name ?? "").trim();
    if (!cls || !name) continue;
    const dropLevel = Number(row.drop_level ?? row["drop level"]) || 1;
    (bases[cls] ??= new Map()).set(name, Math.min(dropLevel, bases[cls]?.get(name) ?? Infinity));
  }
  const out = {};
  for (const cls of Object.keys(bases).sort()) {
    out[cls] = [...bases[cls]]
      .map(([name, dropLevel]) => ({ name, dropLevel }))
      .sort((a, b) => a.dropLevel - b.dropLevel || a.name.localeCompare(b.name));
  }
  return {
    generatedAt: now.toISOString(),
    source,
    itemClasses: Object.keys(out),
    bases: out,
  };
}

export function validateGameData(data) {
  if (!data || typeof data !== "object") return "not an object";
  if (!Array.isArray(data.itemClasses)) return "itemClasses missing";
  if (data.itemClasses.length < MIN_CLASSES) return `only ${data.itemClasses.length} item classes`;
  if (!data.bases || typeof data.bases !== "object") return "bases missing";
  return null;
}

// Returns a copy of the item class table with confirmed flags set from data.
// Classes the wiki doesn't list keep their built-in flag.
export function applyGameData(itemClasses, data) {
  if (validateGameData(data)) return { ...itemClasses };
  const known = filterView(data).classes;
  return Object.fromEntries(
    Object.entries(itemClasses).map(([name, info]) => [
      name,
      { ...info, confirmed: info.confirmed || known.has(name) },
    ]),
  );
}

// Base item names for the given classes, lowest drop level first, for the
// chase-base suggestions.
export function basesFor(data, classes) {
  if (validateGameData(data)) return [];
  const { bases } = filterView(data);
  return classes
    .flatMap((c) => (bases[c] ?? []).map((b) => ({ ...b, class: c })))
    .sort((a, b) => a.dropLevel - b.dropLevel || a.name.localeCompare(b.name));
}

// Bases keyed by filter class name, for sending to the window.
export function basesByFilterClass(data) {
  return validateGameData(data) ? {} : filterView(data).bases;
}
