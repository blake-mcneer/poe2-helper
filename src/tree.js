// Passive tree names for the build guide. data/tree.json maps node ids to
// names, kinds and effects, for notables, keystones and ascendancy nodes.

export const TREE_FILE = "data/tree.json";

// trees: { "0_5": <Path of Building tree.json>, ... }, newest first.
// Node ids are stable across versions, so newer versions win and older ones
// only fill in nodes that were removed.
export function summarizeTree(trees, { now = new Date() } = {}) {
  const versions = Object.keys(trees);
  const nodes = {};
  for (const v of [...versions].reverse()) {
    for (const [id, n] of Object.entries(trees[v].nodes ?? {})) {
      const kind = n.isKeystone ? "keystone" : n.isNotable ? "notable" : null;
      if (!kind || !n.name) continue;
      nodes[id] = {
        n: n.name,
        k: kind,
        ...(n.ascendancyName ? { a: n.ascendancyName } : {}),
        s: (n.stats ?? []).slice(0, 4).map((s) => String(s).replace(/\s+/g, " ").trim()),
      };
    }
  }
  // Connections and start points from the newest tree, to order a build's
  // nodes along the path a player actually walks.
  const newest = trees[versions[0]]?.nodes ?? {};
  const seen = new Set();
  const edges = [];
  const starts = {};
  const ascStarts = {};
  for (const [id, n] of Object.entries(newest)) {
    for (const c of n.connections ?? []) {
      const a = Number(id);
      const b = Number(c.id ?? c);
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      if (!Number.isFinite(b) || seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b]);
    }
    for (const cls of n.classesStart ?? []) starts[cls] = Number(id);
    if (n.isAscendancyStart && n.ascendancyName) ascStarts[n.ascendancyName] = Number(id);
  }
  // The game's own build files name passives by string id ("strength89") and
  // ascendancies by internal id ("Warrior1").
  const stringIds = {};
  for (const v of [...versions].reverse()) {
    for (const [id, n] of Object.entries(trees[v].nodes ?? {})) if (n.stringId) stringIds[n.stringId] = Number(id);
  }
  const ascendancyIds = {};
  for (const cls of trees[versions[0]]?.classes ?? []) {
    for (const a of cls.ascendancies ?? []) {
      if (a.internalId) ascendancyIds[a.internalId] = { className: cls.name, ascendancy: a.name ?? a.id };
    }
  }
  return { generatedAt: now.toISOString(), source: "Path of Building (PoE2)", latest: versions[0], versions, nodes, edges, starts, ascStarts, stringIds, ascendancyIds };
}

// Distance of each allocated node from the class start (and ascendancy
// start), walking only through allocated nodes: the order they get taken.
export function pathDistances(tree, nodeIds, { className = null, ascendancy = null } = {}) {
  const allocated = new Set(nodeIds.map(String));
  const adj = new Map();
  for (const [a, b] of tree?.edges ?? []) {
    const A = String(a);
    const B = String(b);
    if (!allocated.has(A) && !allocated.has(B)) continue;
    (adj.get(A) ?? adj.set(A, []).get(A)).push(B);
    (adj.get(B) ?? adj.set(B, []).get(B)).push(A);
  }
  const roots = [tree?.starts?.[className], tree?.ascStarts?.[ascendancy]].filter((r) => r !== undefined).map(String);
  const dist = new Map(roots.map((r) => [r, 0]));
  const queue = [...roots];
  while (queue.length) {
    const cur = queue.shift();
    for (const next of adj.get(cur) ?? []) {
      if (dist.has(next) || !allocated.has(next)) continue;
      dist.set(next, dist.get(cur) + 1);
      queue.push(next);
    }
  }
  return dist;
}

export function validateTree(data) {
  if (!data?.nodes) return "nodes missing";
  const count = Object.keys(data.nodes).length;
  if (count < 200) return `only ${count} named nodes`;
  return null;
}

// Named nodes of a build spec, in the order a player would take them:
// ascendancy first, then the main tree along the path from the class start
// (nearest first). Without connection data, keystones come before notables.
export function namedNodes(tree, nodeIds, { className = null, ascendancy = null } = {}) {
  if (!tree?.nodes) return [];
  const dist = tree.edges ? pathDistances(tree, nodeIds, { className, ascendancy }) : new Map();
  const rank = (n) => (n.ascendancy ? 0 : { keystone: 1, notable: 2, ascendancy: 0 }[n.kind] ?? 3);
  const far = (n) => dist.get(n.id) ?? Infinity;
  return nodeIds
    .map((id) => ({ id: String(id), ...tree.nodes[id] }))
    .filter((n) => n.n)
    .map((n) => ({ id: n.id, name: n.n, kind: n.k, ascendancy: n.a ?? null, stats: n.s ?? [], steps: Number.isFinite(far(n)) ? far(n) : null }))
    .sort((a, b) => {
      const ra = a.ascendancy ? 0 : 1;
      const rb = b.ascendancy ? 0 : 1;
      if (ra !== rb) return ra - rb;
      if (dist.size) {
        const d = (a.steps ?? Infinity) - (b.steps ?? Infinity);
        if (d) return d;
      }
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
}
