// Price tiers from poe.ninja (refreshed daily by GitHub Actions into
// data/prices.json). The filter uses them to make valuable drops stand out.
// Values are converted to divine orbs so tiers don't depend on poe.ninja's
// reference currency.

export const PRICES_FILE = "data/prices.json";

// Tier thresholds, in divine orbs.
export const TIERS = {
  top: 1, // worth at least a divine
  good: 0.1, // worth picking up and selling
  unique: 0.5, // a unique on this base can be worth half a divine or more
};

const round = (n) => Math.round(n * 1000) / 1000;

// Exchange overviews list values by item id; names are in the top-level
// items list (core.items only holds the reference currencies).
function exchangeRows(body) {
  const names = new Map(
    [...(body?.core?.items ?? []), ...(body?.items ?? [])].map((i) => [i.id, i.name ?? i.text]),
  );
  return (body?.lines ?? [])
    .map((l) => ({ name: names.get(l.id) ?? l.name ?? null, value: Number(l.primaryValue) }))
    .filter((r) => r.name && Number.isFinite(r.value) && r.value > 0);
}

export function summarizePrices({ league, exchange, uniques, now = new Date() }) {
  const unit = exchange.find((e) => e.body?.core?.primary)?.body.core.primary ?? null;
  const rows = exchange.flatMap((e) => exchangeRows(e.body));
  const divine = rows.find((r) => r.name === "Divine Orb");
  const divineValue = /divine/i.test(unit ?? "") ? 1 : divine?.value ?? null;

  const toDiv = (v) => (divineValue ? round(v / divineValue) : null);
  const currency = rows
    .map((r) => ({ name: r.name, value: round(r.value), divines: toDiv(r.value) }))
    .sort((a, b) => b.value - a.value);

  const byBase = new Map();
  for (const u of uniques) {
    for (const l of u.body?.lines ?? []) {
      const value = Number(l.primaryValue);
      if (!l.baseType || !Number.isFinite(value)) continue;
      const entry = byBase.get(l.baseType) ?? { baseType: l.baseType, maxValue: 0, names: [] };
      if (value > entry.maxValue) {
        entry.maxValue = value;
        entry.names = [l.name, ...entry.names.filter((n) => n !== l.name)];
      } else if (!entry.names.includes(l.name)) {
        entry.names.push(l.name);
      }
      byBase.set(l.baseType, entry);
    }
  }
  const uniqueBases = [...byBase.values()]
    .map((b) => ({ ...b, maxValue: round(b.maxValue), divines: toDiv(b.maxValue), names: b.names.slice(0, 5) }))
    .sort((a, b) => b.maxValue - a.maxValue);

  const at = (list, min) => list.filter((x) => x.divines !== null && x.divines >= min);
  return {
    generatedAt: now.toISOString(),
    source: "poe.ninja",
    league: league?.name ?? league?.id ?? null,
    unit,
    divineValue,
    tiers: {
      topCurrency: at(currency, TIERS.top).map((c) => c.name),
      goodCurrency: currency.filter((c) => c.divines !== null && c.divines >= TIERS.good && c.divines < TIERS.top).map((c) => c.name),
      valuableUniqueBases: at(uniqueBases, TIERS.unique).map((u) => u.baseType),
    },
    currency,
    uniqueBases,
  };
}

export function validatePrices(data) {
  if (!data || typeof data !== "object") return "not an object";
  if (!data.divineValue) return "couldn't find the value of a Divine Orb";
  if (!Array.isArray(data.currency) || data.currency.length < 5) return "too few currency prices";
  if (!data.tiers) return "tiers missing";
  return null;
}
