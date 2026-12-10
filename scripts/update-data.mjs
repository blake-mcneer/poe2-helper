#!/usr/bin/env node
// Refreshes data/game-data.json from the Path of Exile 2 community wiki
// (poe2wiki.net), using its MediaWiki Cargo query API. Runs daily on GitHub
// Actions so every copy of the app shares one download instead of each one
// querying the wiki itself.
//
// Usage: node scripts/update-data.mjs [--dry-run]

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import { DATA_FILE, normalizeRows, validateGameData } from "../src/gamedata.js";

const API = "https://www.poe2wiki.net/w/api.php";
const PAGE = 500;
const USER_AGENT = "poe2-helper/0.1 (https://github.com/blake-mcneer/poe2-helper; data refresh, once a day)";
const dryRun = process.argv.includes("--dry-run");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Normal-rarity, droppable items: these are the base types the filter can match.
const QUERY = {
  action: "cargoquery",
  format: "json",
  tables: "items",
  fields: "items.name=name,items.class=class,items.drop_level=drop_level",
  where: 'items.rarity_id="normal" AND items.drop_enabled=1',
  limit: String(PAGE),
};

async function fetchPage(offset) {
  const url = `${API}?${new URLSearchParams({ ...QUERY, offset: String(offset) })}`;
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`Wiki answered HTTP ${res.status} for ${url}`);
  const body = await res.json();
  if (body.error) throw new Error(`Wiki API error: ${body.error.code}: ${body.error.info}`);
  return (body.cargoquery ?? []).map((r) => r.title);
}

async function main() {
  const rows = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await fetchPage(offset);
    rows.push(...page);
    console.log(`Fetched ${rows.length} rows`);
    if (page.length < PAGE || offset > 20000) break;
    await sleep(1000); // be gentle with the wiki
  }

  const data = normalizeRows(rows, { source: "poe2wiki.net (Cargo: items)" });
  const problem = validateGameData(data);
  if (problem) throw new Error(`Refusing to save suspicious data: ${problem}`);

  console.log(`${data.itemClasses.length} item classes, ${rows.length} bases`);
  console.log(data.itemClasses.join(", "));
  if (dryRun) return;

  // Only rewrite the file when the content changed, so the daily job doesn't
  // make a commit every day just for a new timestamp.
  try {
    const old = JSON.parse(await readFile(DATA_FILE, "utf8"));
    if (JSON.stringify(old.bases) === JSON.stringify(data.bases)) {
      console.log("No changes.");
      return;
    }
  } catch {
    // no existing file
  }
  await mkdir(dirname(DATA_FILE), { recursive: true });
  await writeFile(DATA_FILE, JSON.stringify(data, null, 1) + "\n");
  console.log(`Wrote ${DATA_FILE}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
