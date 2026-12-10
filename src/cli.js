#!/usr/bin/env node
// Usage: node src/cli.js <config.json> [output.filter]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildFilter } from "./filter.js";

const [configPath, outPath = "out/poe2-helper.filter"] = process.argv.slice(2);

if (!configPath) {
  console.error("Usage: node src/cli.js <config.json> [output.filter]");
  process.exit(1);
}

try {
  const config = JSON.parse(readFileSync(configPath, "utf8"));
  const text = buildFilter(config);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, text);
  console.log(`Wrote ${outPath}`);
  console.log(
    "Copy it to Documents/My Games/Path of Exile 2, then pick it under Options > Game > Item Filter.",
  );
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
