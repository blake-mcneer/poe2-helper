#!/usr/bin/env node
// Checks data/builds.json (the shared build library) so a typo there can't
// break everyone's build list. Exits non-zero with the problem.
import { readFileSync } from "node:fs";
import { BUILDS_FILE, validateBuilds } from "../src/library.js";

const problem = validateBuilds(JSON.parse(readFileSync(BUILDS_FILE, "utf8")));
if (problem) {
  console.error(`${BUILDS_FILE}: ${problem}`);
  process.exit(1);
}
console.log(`${BUILDS_FILE} OK`);
