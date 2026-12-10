#!/usr/bin/env node
// Refreshes data/tree.json: names and effects of the passive tree's notables,
// keystones and ascendancy nodes, from Path of Building (PoE2)'s tree data on
// GitHub. The build guide uses it to turn a build's node numbers into names.
// Small travel nodes are left out; they only add up to the path between
// notables, which the game shows anyway.
//
// Usage: node scripts/update-tree.mjs [--dry-run]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { TREE_FILE, summarizeTree, validateTree } from "../src/tree.js";

const REPO = "PathOfBuildingCommunity/PathOfBuilding-PoE2";
const HEADERS = { "User-Agent": "poe2-helper (github.com/blake-mcneer/poe2-helper)" };
const dryRun = process.argv.includes("--dry-run");

async function getJson(url) {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

// Tree folders are named like 0_5 or 1_0; take the newest few.
async function treeVersions() {
  const list = await getJson(`https://api.github.com/repos/${REPO}/contents/src/TreeData`);
  return list
    .filter((e) => e.type === "dir" && /^\d+_\d+$/.test(e.name))
    .map((e) => e.name)
    .sort((a, b) => {
      const [a1, a2] = a.split("_").map(Number);
      const [b1, b2] = b.split("_").map(Number);
      return b1 - a1 || b2 - a2;
    });
}

async function main() {
  const versions = (await treeVersions()).slice(0, 3);
  console.log("Tree versions:", versions.join(", "));
  const trees = {};
  for (const v of versions) {
    const raw = await getJson(`https://raw.githubusercontent.com/${REPO}/HEAD/src/TreeData/${v}/tree.json`);
    trees[v] = raw;
  }
  const data = summarizeTree(trees);
  const problem = validateTree(data);
  if (problem) throw new Error(`Refusing to save suspicious tree data: ${problem}`);
  console.log(`Latest ${data.latest}: ${Object.keys(data.nodes).length} named nodes`);
  if (dryRun) return;

  try {
    const old = JSON.parse(await readFile(TREE_FILE, "utf8"));
    if (JSON.stringify(old.nodes) === JSON.stringify(data.nodes) && old.latest === data.latest) {
      console.log("Tree unchanged.");
      return;
    }
  } catch {
    // no existing file
  }
  await mkdir(dirname(TREE_FILE), { recursive: true });
  await writeFile(TREE_FILE, JSON.stringify(data) + "\n");
  console.log(`Wrote ${TREE_FILE}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
