#!/usr/bin/env node
// Developer tool. Usage: node src/cli.js <build.json> [output.filter]
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { buildFilter } from "./filter.js";

const [configPath, outPath = "out/poe2-helper.filter"] = process.argv.slice(2);

if (!configPath) {
  console.error("Usage: node src/cli.js <build.json> [output.filter]");
  process.exit(1);
}

try {
  const build = JSON.parse(readFileSync(configPath, "utf8"));
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, buildFilter(build));
  console.log(`Wrote ${outPath}`);
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
