// Build library: a shared list of builds kept in the GitHub repo
// (data/builds.json, which everyone's app downloads) plus each player's own
// saved imports. A build entry points at something the importer understands:
// a Maxroll / pob.codes / pobb.in link, a Path of Building code or a friend code.

import { linkToDownload } from "./pob.js";
import { isFriendCode } from "./presets.js";
import { CLASSES } from "./profiles.js";

export const BUILDS_FILE = "data/builds.json";

export function validEntry(b) {
  if (!b || typeof b !== "object") return "not an object";
  if (!b.name || typeof b.name !== "string") return "missing name";
  if (!CLASSES[b.className]) return `unknown class ${b.className}`;
  const src = String(b.source ?? "").trim();
  if (!src) return "missing source";
  if (!linkToDownload(src) && !isFriendCode(src) && !/^[A-Za-z0-9_-]{40,}$/.test(src)) {
    return "source must be a Maxroll, pob.codes or pobb.in link, a Path of Building code, or a friend code";
  }
  return null;
}

export function validateBuilds(data) {
  if (!data || !Array.isArray(data.builds)) return "builds list missing";
  const bad = data.builds.map((b, i) => [i, validEntry(b)]).find(([, e]) => e);
  return bad ? `entry ${bad[0] + 1}: ${bad[1]}` : null;
}

// Entries for the dropdown: the chosen class first, then the rest.
export function libraryOptions(groupBuilds = [], myBuilds = [], className = null) {
  const label = (b) => `${b.ascendancy ? `${b.className} / ${b.ascendancy}` : b.className}: ${b.name}`;
  const sort = (list) =>
    [...list].sort((a, b) => (a.className === className ? 0 : 1) - (b.className === className ? 0 : 1) || label(a).localeCompare(label(b)));
  return {
    group: sort(groupBuilds.filter((b) => !validEntry(b))).map((b) => ({ ...b, label: label(b) })),
    mine: sort(myBuilds).map((b) => ({ ...b, label: label(b) })),
  };
}

// Remembers an import in the player's own list (newest first, no repeats).
export function rememberBuild(myBuilds = [], entry, max = 30) {
  const rest = myBuilds.filter((b) => b.source !== entry.source);
  return [{ ...entry, savedAt: new Date().toISOString() }, ...rest].slice(0, max);
}

// Where to look for builds, per class. These open in the browser.
export function findBuildLinks(className) {
  const slug = String(className ?? "").toLowerCase();
  const maxroll = slug
    ? `https://maxroll.gg/poe2/build-guides?filter%5Bclasses%5D%5Btaxonomy%5D=taxonomies.classes&filter%5Bclasses%5D%5Bvalue%5D=${encodeURIComponent(slug)}`
    : "https://maxroll.gg/poe2/build-guides";
  return [
    { site: "poe.ninja", what: "most played builds", url: "https://poe.ninja/poe2/builds" },
    { site: "Maxroll", what: `${className ?? ""} guides`.trim(), url: maxroll },
    { site: "Mobalytics", what: "builds by class", url: "https://mobalytics.gg/poe-2/builds" },
  ];
}
