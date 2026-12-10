// Class and ascendancy profiles for Path of Exile 2 (1.0 roster, December 2026).
//
// Item class names must match the game exactly, or the game refuses to load the
// filter. Names marked confirmed: false are new in 1.0 or not yet checked in game.
// They are only used where the player ticks them, never in the hide rules, so a
// wrong name can't silently break everyone's filter.

export const ITEM_CLASSES = {
  // Weapons
  "Bows": { kind: "weapon", confirmed: true },
  "Crossbows": { kind: "weapon", confirmed: true },
  "Quarterstaves": { kind: "weapon", confirmed: true },
  "Spears": { kind: "weapon", confirmed: true },
  "One Hand Maces": { kind: "weapon", confirmed: true },
  "Two Hand Maces": { kind: "weapon", confirmed: true },
  "Sceptres": { kind: "weapon", confirmed: true },
  "Wands": { kind: "weapon", confirmed: true },
  "Staves": { kind: "weapon", confirmed: true },
  "Talismans": { kind: "weapon", confirmed: false },
  "Daggers": { kind: "weapon", confirmed: false },
  "Traps": { kind: "weapon", confirmed: false },
  "One Hand Swords": { kind: "weapon", confirmed: false },
  "Two Hand Swords": { kind: "weapon", confirmed: false },
  "One Hand Axes": { kind: "weapon", confirmed: false },
  "Two Hand Axes": { kind: "weapon", confirmed: false },
  "Flails": { kind: "weapon", confirmed: false },
  // Off-hands
  "Quivers": { kind: "offhand", confirmed: true },
  "Foci": { kind: "offhand", confirmed: true },
  "Shields": { kind: "offhand", confirmed: true },
  "Bucklers": { kind: "offhand", confirmed: true },
  // Armour
  "Body Armours": { kind: "armour", confirmed: true },
  "Helmets": { kind: "armour", confirmed: true },
  "Gloves": { kind: "armour", confirmed: true },
  "Boots": { kind: "armour", confirmed: true },
  // Jewellery
  "Rings": { kind: "jewellery", confirmed: true },
  "Amulets": { kind: "jewellery", confirmed: true },
  "Belts": { kind: "jewellery", confirmed: true },
};

export const ARMOUR_CLASSES = Object.keys(ITEM_CLASSES).filter(
  (c) => ITEM_CLASSES[c].kind === "armour",
);
export const JEWELLERY_CLASSES = Object.keys(ITEM_CLASSES).filter(
  (c) => ITEM_CLASSES[c].kind === "jewellery",
);
// Gear the hide rules may act on: only confirmed weapon, off-hand and armour classes.
// Pass an item class table updated from game data to confirm the 1.0 names.
export function hideableGear(itemClasses = ITEM_CLASSES) {
  return Object.keys(itemClasses).filter(
    (c) => itemClasses[c].confirmed && ["weapon", "offhand", "armour"].includes(itemClasses[c].kind),
  );
}
export const HIDEABLE_GEAR = hideableGear();

// Defence types map to filter conditions on the item's base defences.
export const DEFENCES = {
  armour: { label: "Armour (Strength)", condition: "BaseArmour > 0" },
  evasion: { label: "Evasion (Dexterity)", condition: "BaseEvasion > 0" },
  energyShield: { label: "Energy Shield (Intelligence)", condition: "BaseEnergyShield > 0" },
};

export const CLASSES = {
  Warrior: {
    ascendancies: ["Warbringer", "Titan", "Smith of Kitava"],
    weapons: ["One Hand Maces", "Two Hand Maces", "Shields"],
    defences: ["armour"],
  },
  Huntress: {
    ascendancies: ["Amazon", "Ritualist", "Spirit Walker"],
    weapons: ["Spears", "Bucklers"],
    defences: ["evasion"],
  },
  Sorceress: {
    ascendancies: ["Stormweaver", "Chronomancer", "Disciple of Varashta"],
    weapons: ["Staves", "Wands", "Foci"],
    defences: ["energyShield"],
  },
  Mercenary: {
    ascendancies: ["Witchhunter", "Gemling Legionnaire", "Tactician"],
    weapons: ["Crossbows"],
    defences: ["armour", "evasion"],
  },
  Monk: {
    ascendancies: ["Invoker", "Acolyte of Chayula", "Martial Artist"],
    weapons: ["Quarterstaves"],
    defences: ["evasion", "energyShield"],
  },
  Druid: {
    ascendancies: ["Shaman", "Oracle"],
    weapons: ["Talismans", "Staves"],
    defences: ["armour", "energyShield"],
  },
  Ranger: {
    ascendancies: ["Deadeye", "Pathfinder"],
    weapons: ["Bows", "Quivers"],
    defences: ["evasion"],
  },
  Witch: {
    ascendancies: ["Infernalist", "Blood Mage", "Lich"],
    weapons: ["Sceptres", "Wands", "Foci"],
    defences: ["energyShield"],
  },
  Shadow: {
    ascendancies: ["Assassin", "Infiltrator"],
    weapons: ["Daggers"],
    defences: ["evasion", "energyShield"],
  },
  Duelist: {
    ascendancies: ["Knight", "Master-at-Arms"],
    weapons: ["One Hand Swords", "Two Hand Swords"],
    defences: ["armour", "evasion"],
  },
};

// Leveling phases, decided from the character's level (read from Client.txt).
export const PHASES = [
  { id: "early", label: "Early campaign", maxLevel: 29 },
  { id: "campaign", label: "Late campaign", maxLevel: 64 },
  { id: "endgame", label: "Endgame maps", maxLevel: Infinity },
];

export function phaseForLevel(level) {
  const lvl = Number(level) || 1;
  return PHASES.find((p) => lvl <= p.maxLevel);
}

// Starting settings for a class, which the player can then adjust in the app.
export function defaultBuild(className) {
  const profile = CLASSES[className];
  if (!profile) throw new Error(`Unknown class: ${className}`);
  return {
    className,
    ascendancy: profile.ascendancies[0],
    weaponClasses: [...profile.weapons],
    defences: [...profile.defences],
    strictness: "regular",
    characterLevel: 1,
    highlightBaseTypes: [],
    showSalvage: true,
    showPrices: true,
  };
}
