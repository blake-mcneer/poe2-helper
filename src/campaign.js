// Campaign helper: which zone the player is in (from the game log) and which
// permanent quest rewards are there or coming up, so nobody skips them.

const norm = (s) => String(s ?? "").toLowerCase().replace(/^the /, "").trim();

// zone: { areaId, level } or { name } from logwatch.parseZone.
export function resolveZone(zone, areas = {}) {
  if (!zone) return null;
  if (zone.areaId && areas[zone.areaId]) {
    const a = areas[zone.areaId];
    return { id: zone.areaId, name: a.name, act: a.act, level: zone.level ?? a.level, map: !!a.map };
  }
  if (zone.name) {
    const hit = Object.entries(areas).find(([, a]) => norm(a.name) === norm(zone.name));
    if (hit) return { id: hit[0], name: hit[1].name, act: hit[1].act, level: hit[1].level, map: !!hit[1].map };
    return { id: null, name: zone.name, act: null, level: null, map: false };
  }
  return { id: zone.areaId ?? null, name: zone.areaId ?? "Unknown area", act: null, level: zone.level ?? null, map: false };
}

export const rewardId = (r) => `${r.act}:${r.area}:${r.from}`;

export function rewardsInZone(rewards, zoneName) {
  return (rewards ?? []).filter((r) => norm(r.area) === norm(zoneName));
}

// Rewards not yet ticked off, current act first.
export function openRewards(rewards, done = {}, act = null) {
  return (rewards ?? [])
    .filter((r) => !done[rewardId(r)])
    .sort((a, b) => (a.act === act ? -1 : 0) - (b.act === act ? -1 : 0) || a.act - b.act || (a.areaLevel ?? 0) - (b.areaLevel ?? 0));
}
