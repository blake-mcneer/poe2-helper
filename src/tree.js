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
      const kind = n.isKeystone ? "keystone" : n.isNotable ? "notable" : n.ascendancyName && !n.isAscendancyStart ? "ascendancy" : null;
      if (!kind || !n.name) continue;
      nodes[id] = {
        n: n.name,
        k: kind,
        ...(n.ascendancyName ? { a: n.ascendancyName } : {}),
        s: (n.stats ?? []).slice(0, 4).map((s) => String(s).replace(/\s+/g, " ").trim()),
      };
    }
  }
  return { generatedAt: now.toISOString(), source: "Path of Building (PoE2)", latest: versions[0], versions, nodes };
}

export function validateTree(data) {
  if (!data?.nodes) return "nodes missing";
  const count = Object.keys(data.nodes).length;
  if (count < 200) return `only ${count} named nodes`;
  return null;
}

// Named nodes of a build spec, sorted the way a player would work through
// them: ascendancy first, then keystones, then notables.
export function namedNodes(tree, nodeIds) {
  if (!tree?.nodes) return [];
  const rank = (n) => (n.ascendancy ? 0 : { keystone: 1, notable: 2, ascendancy: 0 }[n.kind] ?? 3);
  return nodeIds
    .map((id) => ({ id: String(id), ...tree.nodes[id] }))
    .filter((n) => n.n)
    .map((n) => ({ id: n.id, name: n.n, kind: n.k, ascendancy: n.a ?? null, stats: n.s ?? [] }))
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
