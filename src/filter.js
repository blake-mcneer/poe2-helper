// Builds a Path of Exile 2 loot filter (.filter text) from a build.
// The game reads loot filters as plain text from the Documents folder, so
// generating them is fully within the game's terms of service.
//
// Filters are first-match-wins: the first block an item matches decides it.
// So blocks run from most valuable / most specific down to the hide rules.

import {
  ARMOUR_CLASSES,
  DEFENCES,
  ITEM_CLASSES,
  JEWELLERY_CLASSES,
  hideableGear,
  phaseForLevel,
} from "./profiles.js";

export const STRICTNESS = ["soft", "regular", "strict"];
const MAPS_AREA_LEVEL = 65;
const CRAFT_ITEM_LEVEL = 79;

const C = {
  orange: "255 140 0 255",
  yellow: "255 255 0 255",
  white: "255 255 255 255",
  black: "0 0 0 255",
  gold: "200 160 60 255",
  teal: "30 200 200 255",
  purple: "170 90 230 255",
  green: "60 220 110 255",
  grey: "150 150 150 255",
  red: "220 30 30 255",
};

const quote = (names) => names.map((n) => `"${String(n).replace(/"/g, "")}"`).join(" ");

function block(kind, comment, lines) {
  return [`# ${comment}`, kind, ...lines.map((l) => `    ${l}`), ""].join("\n");
}

export function validateBuild(build) {
  const errors = [];
  if (!build || typeof build !== "object") return ["Build must be an object."];
  if (!STRICTNESS.includes(build.strictness)) {
    errors.push(`strictness must be one of: ${STRICTNESS.join(", ")}`);
  }
  for (const key of ["weaponClasses", "defences", "highlightBaseTypes"]) {
    if (build[key] !== undefined && !Array.isArray(build[key])) {
      errors.push(`${key} must be a list.`);
    }
  }
  for (const c of build.weaponClasses ?? []) {
    if (!ITEM_CLASSES[c]) errors.push(`Unknown item class: ${c}`);
  }
  for (const d of build.defences ?? []) {
    if (!DEFENCES[d]) errors.push(`Unknown defence: ${d}`);
  }
  return errors;
}

// itemClasses: the item class table, possibly updated from game data so that
// newly confirmed names can be used in hide rules.
// prices: price data from poe.ninja (see prices.js) for "worth selling" tiers.
export function buildFilter(build, { now = new Date(), itemClasses = ITEM_CLASSES, prices = null } = {}) {
  const errors = validateBuild(build);
  if (errors.length) throw new Error(errors.join("\n"));

  const weapons = build.weaponClasses ?? [];
  const defences = build.defences ?? [];
  const chase = (build.highlightBaseTypes ?? []).filter((b) => b.trim());
  const strict = STRICTNESS.indexOf(build.strictness);
  const phase = phaseForLevel(build.characterLevel);
  const hideable = hideableGear(itemClasses);
  const offBuildGear = hideable.filter((c) => !weapons.includes(c));

  const out = [
    `# poe2-helper loot filter`,
    `# Build: ${build.className ?? "Custom"}${build.ascendancy ? ` / ${build.ascendancy}` : ""}`,
    `# Level ${build.characterLevel ?? 1} (${phase.label}), strictness: ${build.strictness}`,
    `# Generated ${now.toISOString()}`,
    "",
  ];
  const add = (...blocks) => out.push(...blocks);
  const tiers = build.showPrices !== false ? prices?.tiers : null;
  if (tiers) {
    out.splice(4, 0, `# Prices: poe.ninja, ${prices.league ?? "current league"}, ${prices.generatedAt?.slice(0, 10)}`);
  }

  // --- Worth selling: price tiers from poe.ninja ----------------------------------
  if (tiers?.valuableUniqueBases?.length) {
    add(
      block("Show", "Uniques on a base where one is worth 0.5+ divine", [
        "Rarity Unique",
        `BaseType == ${quote(tiers.valuableUniqueBases)}`,
        `SetTextColor ${C.white}`,
        `SetBackgroundColor ${C.red}`,
        `SetBorderColor ${C.white}`,
        "SetFontSize 45",
        "PlayAlertSound 6 300",
        "PlayEffect Red",
        "MinimapIcon 0 Red Star",
      ]),
    );
  }
  if (tiers?.topCurrency?.length) {
    add(
      block("Show", "Top currency: worth 1+ divine", [
        `BaseType == ${quote(tiers.topCurrency)}`,
        `SetTextColor ${C.red}`,
        `SetBackgroundColor ${C.white}`,
        `SetBorderColor ${C.red}`,
        "SetFontSize 45",
        "PlayAlertSound 6 300",
        "PlayEffect Red",
        "MinimapIcon 0 Red Star",
      ]),
    );
  }
  if (tiers?.goodCurrency?.length) {
    add(
      block("Show", "Good currency: worth 0.1+ divine", [
        `BaseType == ${quote(tiers.goodCurrency)}`,
        `SetTextColor ${C.black}`,
        `SetBackgroundColor ${C.gold}`,
        `SetBorderColor ${C.black}`,
        "SetFontSize 42",
        "PlayAlertSound 2 300",
        "PlayEffect Yellow",
        "MinimapIcon 1 Yellow Circle",
      ]),
    );
  }

  // --- Always shown: valuable to everyone -------------------------------------
  add(
    block("Show", "Uniques", [
      "Rarity Unique",
      `SetTextColor ${C.orange}`,
      `SetBorderColor ${C.orange}`,
      "SetFontSize 42",
      "PlayAlertSound 3 300",
      "PlayEffect Brown",
      "MinimapIcon 0 Brown Star",
    ]),
  );

  if (chase.length) {
    add(
      block("Show", "Chase bases you picked", [
        `BaseType == ${quote(chase)}`,
        `SetTextColor ${C.black}`,
        `SetBackgroundColor ${C.teal}`,
        `SetBorderColor ${C.white}`,
        "SetFontSize 44",
        "PlayAlertSound 2 300",
        "PlayEffect Cyan",
        "MinimapIcon 0 Cyan Diamond",
      ]),
    );
  }

  add(
    block("Show", "Currency", [
      'Class == "Stackable Currency"',
      `SetTextColor ${C.gold}`,
      `SetBorderColor ${C.gold}`,
      "SetFontSize 40",
    ]),
    block("Show", "Waystones (worth running or selling)", [
      'Class == "Waystones"',
      `SetTextColor ${C.white}`,
      `SetBorderColor ${C.white}`,
      "SetFontSize 38",
      "MinimapIcon 1 White Square",
    ]),
    block("Show", "Skill gems", [
      'Class == "Uncut Skill Gems" "Uncut Support Gems" "Uncut Spirit Gems"',
      `SetTextColor ${C.teal}`,
      `SetBorderColor ${C.teal}`,
      "SetFontSize 38",
    ]),
    block("Show", "Jewels", [
      'Class == "Jewels"',
      `SetTextColor ${C.purple}`,
      `SetBorderColor ${C.purple}`,
      "SetFontSize 38",
    ]),
    block("Show", "Rare jewellery (useful to anyone, often sells)", [
      "Rarity Rare",
      `Class == ${quote(JEWELLERY_CLASSES)}`,
      `SetTextColor ${C.yellow}`,
      `SetBorderColor ${C.gold}`,
      "SetFontSize 40",
      "MinimapIcon 1 Yellow Circle",
    ]),
  );

  // --- Build gear ---------------------------------------------------------------
  if (weapons.length) {
    add(
      block("Show", "Rare weapons for your build", [
        "Rarity Rare",
        `Class == ${quote(weapons)}`,
        `SetTextColor ${C.black}`,
        `SetBackgroundColor ${C.yellow}`,
        `SetBorderColor ${C.black}`,
        "SetFontSize 42",
        "PlayAlertSound 1 250",
        "PlayEffect Yellow",
        "MinimapIcon 0 Yellow Triangle",
      ]),
    );
  }

  for (const d of defences) {
    add(
      block("Show", `Rare armour with ${DEFENCES[d].label}`, [
        "Rarity Rare",
        `Class == ${quote(ARMOUR_CLASSES)}`,
        DEFENCES[d].condition,
        `SetTextColor ${C.yellow}`,
        `SetBorderColor ${C.yellow}`,
        "SetFontSize 38",
      ]),
    );
  }

  // Crafting bases: in endgame, high item level normal/magic bases for the build.
  if (phase.id === "endgame" && weapons.length) {
    add(
      block("Show", `Crafting bases: your weapons at item level ${CRAFT_ITEM_LEVEL}+`, [
        "Rarity Normal Magic",
        `Class == ${quote(weapons)}`,
        `ItemLevel >= ${CRAFT_ITEM_LEVEL}`,
        `SetTextColor ${C.white}`,
        `SetBorderColor ${C.green}`,
        "SetFontSize 38",
        "MinimapIcon 2 Green Triangle",
      ]),
    );
  }

  // Leveling: weapon upgrades matter most early on, so show magic and normal
  // weapons of your type loudly during the campaign.
  if (phase.id !== "endgame" && weapons.length) {
    add(
      block("Show", "Leveling: magic weapons for your build", [
        "Rarity Magic",
        `Class == ${quote(weapons)}`,
        `SetBorderColor ${C.teal}`,
        "SetFontSize 38",
      ]),
    );
    if (phase.id === "early") {
      add(
        block("Show", "Leveling: normal weapons for your build", [
          "Rarity Normal",
          `Class == ${quote(weapons)}`,
          `SetBorderColor ${C.grey}`,
          "SetFontSize 34",
        ]),
      );
    }
  }

  // --- Salvage ----------------------------------------------------------------
  // Quality items break down into quality currency; socketed ones into Artificer's shards.
  if (build.showSalvage !== false) {
    add(
      block("Show", "Salvage: gear with quality", [
        "Rarity Normal Magic",
        "Quality > 0",
        `SetBorderColor ${C.green}`,
        "SetFontSize 32",
      ]),
      block("Show", "Salvage: gear with sockets", [
        "Rarity Normal Magic",
        "Sockets > 0",
        `SetBorderColor ${C.green}`,
        "SetFontSize 32",
      ]),
    );
  }

  // --- Hide rules -----------------------------------------------------------------
  // Only ever hide confirmed gear classes, so currency, quest items and anything
  // new or unknown falls through to the catch-all and stays visible.
  if (strict >= 1 && offBuildGear.length) {
    if (phase.id === "endgame") {
      add(
        block("Hide", "Endgame: normal and magic gear", [
          "Rarity Normal Magic",
          `Class == ${quote(hideable)}`,
          `AreaLevel >= ${MAPS_AREA_LEVEL}`,
        ]),
      );
    } else if (phase.id === "campaign") {
      add(
        block("Hide", "Late campaign: normal gear outside your build", [
          "Rarity Normal",
          `Class == ${quote(offBuildGear)}`,
        ]),
      );
    }
  }
  if (strict >= 2 && offBuildGear.length) {
    if (phase.id === "endgame") {
      add(
        block("Hide", "Strict endgame: rare gear outside your build", [
          "Rarity Rare",
          `Class == ${quote(offBuildGear)}`,
          `AreaLevel >= ${MAPS_AREA_LEVEL}`,
        ]),
      );
    } else {
      add(
        block("Hide", "Strict campaign: magic gear outside your build", [
          "Rarity Magic",
          `Class == ${quote(offBuildGear)}`,
        ]),
      );
    }
  }

  // --- Catch-all ----------------------------------------------------------------
  add(block("Show", "Everything else", ["SetFontSize 30"]));

  return out.join("\n");
}
