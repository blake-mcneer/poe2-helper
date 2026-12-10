// Game data (item classes and base items) refreshed from the community wiki.
// The app works without it, using the built-in names in profiles.js; when it
// has it, item classes the wiki knows about count as confirmed.

export const DATA_FILE = "data/game-data.json";
export const MIN_CLASSES = 10; // sanity check: a real data set has many more

// Turns wiki rows ({ name, class, drop_level }) into the app's data shape.
export function normalizeRows(rows, { source, now = new Date() } = {}) {
  const bases = {};
  for (const row of rows) {
    const cls = String(row.class ?? "").trim();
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
  const known = new Set(data.itemClasses);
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
  return classes
    .flatMap((c) => (data.bases[c] ?? []).map((b) => ({ ...b, class: c })))
    .sort((a, b) => a.dropLevel - b.dropLevel || a.name.localeCompare(b.name));
}
