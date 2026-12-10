// Friend codes: a whole build setup as one short line of text you can paste
// into Discord. Your level isn't included; each player's own log sets that.

import { DEFENCES, ITEM_CLASSES, CLASSES } from "./profiles.js";
import { STRICTNESS } from "./filter.js";

const PREFIX = "POE2H1.";

const b64url = (s) => Buffer.from(s, "utf8").toString("base64url");
const unb64url = (s) => Buffer.from(s, "base64url").toString("utf8");

export function encodeBuild(build) {
  const compact = {
    c: build.className,
    a: build.ascendancy,
    w: build.weaponClasses ?? [],
    d: build.defences ?? [],
    s: build.strictness,
    b: build.highlightBaseTypes ?? [],
    v: build.showSalvage !== false ? 1 : 0,
    p: build.showPrices !== false ? 1 : 0,
  };
  return PREFIX + b64url(JSON.stringify(compact));
}

export function isFriendCode(text) {
  return typeof text === "string" && text.trim().startsWith(PREFIX);
}

// Returns a build, or throws with a message a player can understand.
export function decodeBuild(code) {
  if (!isFriendCode(code)) throw new Error("That isn't a PoE2 Helper build code.");
  let c;
  try {
    c = JSON.parse(unb64url(code.trim().slice(PREFIX.length)));
  } catch {
    throw new Error("That build code is damaged. Ask your friend to copy it again.");
  }
  if (!CLASSES[c.c]) throw new Error(`Unknown class in build code: ${c.c}`);
  const strings = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);
  return {
    className: c.c,
    ascendancy: CLASSES[c.c].ascendancies.includes(c.a) ? c.a : CLASSES[c.c].ascendancies[0],
    weaponClasses: strings(c.w).filter((w) => ITEM_CLASSES[w]),
    defences: strings(c.d).filter((d) => DEFENCES[d]),
    strictness: STRICTNESS.includes(c.s) ? c.s : "regular",
    characterLevel: 1,
    highlightBaseTypes: strings(c.b).slice(0, 50),
    showSalvage: c.v !== 0,
    showPrices: c.p !== 0,
  };
}
