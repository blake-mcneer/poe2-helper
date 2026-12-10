#!/usr/bin/env node
// Refreshes data/prices.json from poe.ninja's Path of Exile 2 economy API.
// Runs once a day on GitHub Actions. poe.ninja asks desktop apps to go
// through their own backend rather than call it directly, so the app only
// ever downloads this file from the repo.
//
// Usage: node scripts/update-prices.mjs [--dry-run]

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { PRICES_FILE, summarizePrices, validatePrices } from "../src/prices.js";

const API = "https://poe.ninja/poe2/api/economy";
const USER_AGENT = "poe2-helper/0.3 (https://github.com/blake-mcneer/poe2-helper; daily price snapshot)";
const EXCHANGE_TYPES = ["Currency", "Fragments", "Runes", "Essences", "SoulCores", "Abyss", "Ritual", "Breach", "Delirium", "Expedition"];
const UNIQUE_TYPES = ["UniqueWeapons", "UniqueArmours", "UniqueAccessories", "UniqueJewels", "UniqueCharms", "UniqueFlasks"];
const dryRun = process.argv.includes("--dry-run");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(path) {
  const res = await fetch(`${API}${path}`, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } });
  if (!res.ok) throw new Error(`poe.ninja answered HTTP ${res.status} for ${path}`);
  return res.json();
}

async function main() {
  const leagues = await get("/leagues");
  const list = Array.isArray(leagues) ? leagues : leagues.leagues ?? [];
  console.log("Leagues:", list.map((l) => l.name ?? l.id).join(", "));
  // Prefer the current challenge league over the permanent ones.
  const permanent = /standard|hardcore|ssf|solo|ruthless/i;
  const league = list.find((l) => !permanent.test(`${l.name ?? ""} ${l.id ?? ""}`)) ?? list[0];
  if (!league?.id) throw new Error(`Couldn't find the current league in: ${JSON.stringify(leagues).slice(0, 300)}`);
  console.log(`League: ${league.name ?? league.id}`);
  const q = (type) => `?league=${encodeURIComponent(league.id)}&type=${type}`;

  const exchange = [];
  for (const type of EXCHANGE_TYPES) {
    try {
      exchange.push({ type, body: await get(`/exchange/current/overview${q(type)}`) });
    } catch (err) {
      console.warn(`Skipping ${type}: ${err.message}`);
    }
    await sleep(1000);
  }
  const uniques = [];
  for (const type of UNIQUE_TYPES) {
    try {
      uniques.push({ type, body: await get(`/stash/current/item/overview${q(type)}`) });
    } catch (err) {
      console.warn(`Skipping ${type}: ${err.message}`);
    }
    await sleep(1000);
  }

  const data = summarizePrices({ league, exchange, uniques });
  const problem = validatePrices(data);
  if (problem) {
    // Show what poe.ninja sent, to fix the parsing if its format changed.
    const sample = exchange[0]?.body;
    console.log("Exchange response keys:", sample && Object.keys(sample));
    console.log("core keys:", sample?.core && Object.keys(sample.core), "primary:", sample?.core?.primary);
    console.log("core.items[0]:", JSON.stringify(sample?.core?.items?.[0])?.slice(0, 400));
    console.log("lines[0]:", JSON.stringify(sample?.lines?.[0])?.slice(0, 400));
    console.log("lines count:", sample?.lines?.length, "items count:", sample?.core?.items?.length);
    console.log("items[0]:", JSON.stringify(sample?.items?.[0])?.slice(0, 300));
    const u = uniques[0]?.body;
    console.log("unique types fetched:", uniques.map((x) => x.type).join(", "));
    console.log("unique response keys:", u && Object.keys(u));
    console.log("unique lines[0]:", JSON.stringify(u?.lines?.[0] ?? u?.items?.[0])?.slice(0, 400));
    throw new Error(`Refusing to save suspicious prices: ${problem}`);
  }
  console.log(
    `${data.currency.length} priced currency items, ${data.uniqueBases.length} unique bases; ` +
      `1 divine = ${data.divineValue} ${data.unit}`,
  );
  console.log("unique types fetched:", uniques.map((x) => x.type).join(", "), "keys:", uniques[0] && Object.keys(uniques[0].body ?? {}));
  const u0 = uniques.find((x) => x.body?.lines?.length)?.body;
  console.log("unique lines:", uniques.map((x) => x.body?.lines?.length ?? 0).join(", "), "first:", JSON.stringify(u0?.lines?.[0])?.slice(0, 500));
  console.log("unique core:", JSON.stringify(u0?.core)?.slice(0, 300));
  console.log("Top currency:", data.currency.slice(0, 8).map((c) => `${c.name} ${c.divines}d`).join(", "));
  if (dryRun) return;

  try {
    const old = JSON.parse(await readFile(PRICES_FILE, "utf8"));
    if (JSON.stringify(old.tiers) === JSON.stringify(data.tiers) && old.league === data.league) {
      console.log("Price tiers unchanged.");
      return;
    }
  } catch {
    // no existing file
  }
  await mkdir(dirname(PRICES_FILE), { recursive: true });
  await writeFile(PRICES_FILE, JSON.stringify(data, null, 1) + "\n");
  console.log(`Wrote ${PRICES_FILE}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
