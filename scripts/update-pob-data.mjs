#!/usr/bin/env node
// Refreshes data/pob-data.json from Path of Building (PoE2)'s data files on
// GitHub: campaign quest rewards, zones, gems and the uniques on each base.
//
// Usage: node scripts/update-pob-data.mjs [--dry-run]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { POB_DATA_FILE, summarizePobData, validatePobData } from "../src/pobdata.js";

const REPO = "PathOfBuildingCommunity/PathOfBuilding-PoE2";
const RAW = `https://raw.githubusercontent.com/${REPO}/HEAD/src/Data`;
const HEADERS = { "User-Agent": "poe2-helper (github.com/blake-mcneer/poe2-helper)" };
const dryRun = process.argv.includes("--dry-run");

async function get(url, as = "text") {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return as === "json" ? res.json() : res.text();
}

async function main() {
  const listing = await get(`https://api.github.com/repos/${REPO}/contents/src/Data/Uniques`, "json");
  const uniqueNames = listing.filter((e) => e.type === "file" && e.name.endsWith(".lua")).map((e) => e.name);
  const uniqueFiles = [];
  for (const name of uniqueNames) uniqueFiles.push(await get(`${RAW}/Uniques/${name}`));

  const data = summarizePobData({
    questRewards: await get(`${RAW}/QuestRewards.lua`),
    worldAreas: await get(`${RAW}/WorldAreas.lua`),
    gems: await get(`${RAW}/Gems.lua`),
    uniqueFiles,
  });
  const problem = validatePobData(data);
  if (problem) throw new Error(`Refusing to save suspicious Path of Building data: ${problem}`);
  console.log(
    `${data.questRewards.length} quest rewards, ${Object.keys(data.areas).length} areas, ` +
      `${Object.keys(data.gems).length} gems, uniques on ${Object.keys(data.uniquesByBase).length} bases`,
  );
  if (dryRun) return;

  try {
    const { generatedAt: _a, ...oldRest } = JSON.parse(await readFile(POB_DATA_FILE, "utf8"));
    const { generatedAt: _b, ...newRest } = data;
    if (JSON.stringify(oldRest) === JSON.stringify(newRest)) {
      console.log("Path of Building data unchanged.");
      return;
    }
  } catch {
    // no existing file
  }
  await mkdir(dirname(POB_DATA_FILE), { recursive: true });
  await writeFile(POB_DATA_FILE, JSON.stringify(data) + "\n");
  console.log(`Wrote ${POB_DATA_FILE}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
