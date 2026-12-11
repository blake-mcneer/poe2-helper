// The window's logic. Talks to the main process only through window.poe2.

const $ = (id) => document.getElementById(id);
const STRICT_HINTS = {
  soft: "Hides nothing. Good for your first playthrough.",
  regular: "Hides plain gear you can't use once it stops mattering: off-build normal items late in the campaign, all normal and magic gear in maps.",
  strict: "Also hides magic off-build gear in the campaign and off-build rares in maps. Keeps the screen clean.",
};

let state = null;
let build = null;
let previewPhase = null; // null = follow the character's level

function chip(label, pressed, onClick, tag) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  if (tag) {
    const t = document.createElement("span");
    t.className = "tag";
    t.textContent = tag;
    b.append(t);
  }
  b.setAttribute("aria-pressed", String(pressed));
  b.addEventListener("click", onClick);
  return b;
}

function toggle(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

function renderStatus() {
  const { data } = state;
  $("char").textContent = state.character ?? "—";
  $("level").textContent = build.characterLevel;
  const phase = data.PHASES.find((p) => build.characterLevel <= (p.maxLevel ?? Infinity)) ?? data.PHASES.at(-1);
  $("phase").textContent = phase.label;
  const log = $("log");
  log.textContent = state.logFound ? "Watching" : "Not found";
  log.className = "v " + (state.logFound ? "ok" : "missing");
  log.title = state.logPath ?? "Use “Find game log…” to point at Client.txt";
}

function render() {
  const { CLASSES, ITEM_CLASSES, DEFENCES } = state.data;

  const classes = $("classes");
  classes.replaceChildren(
    ...Object.entries(CLASSES).map(([name, p]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-pressed", String(name === build.className));
      b.innerHTML = `${name}<small></small>`;
      b.querySelector("small").textContent = p.ascendancies.join(" · ");
      b.addEventListener("click", async () => {
        if (name === build.className) return;
        build = { ...(await window.poe2.defaultBuild(name)), strictness: build.strictness, characterLevel: 1 };
        render();
      });
      return b;
    }),
  );

  $("ascendancies").replaceChildren(
    ...CLASSES[build.className].ascendancies.map((a) =>
      chip(a, a === build.ascendancy, () => {
        build.ascendancy = a;
        render();
      }),
    ),
  );

  const weaponTypes = Object.entries(ITEM_CLASSES).filter(([, v]) => ["weapon", "offhand"].includes(v.kind));
  $("weapons").replaceChildren(
    ...weaponTypes.map(([name, v]) =>
      chip(
        name,
        build.weaponClasses.includes(name),
        () => {
          build.weaponClasses = toggle(build.weaponClasses, name);
          render();
        },
        v.confirmed ? null : "new",
      ),
    ),
  );

  $("newHint").hidden = weaponTypes.every(([, v]) => v.confirmed);

  $("defences").replaceChildren(
    ...Object.entries(DEFENCES).map(([key, d]) =>
      chip(d.label, build.defences.includes(key), () => {
        build.defences = toggle(build.defences, key);
        render();
      }),
    ),
  );

  $("strictness").replaceChildren(
    ...["soft", "regular", "strict"].map((s) => {
      const b = chip(s[0].toUpperCase() + s.slice(1), build.strictness === s, () => {
        build.strictness = s;
        render();
      });
      return b;
    }),
  );
  $("strictHint").textContent = STRICT_HINTS[build.strictness];

  $("salvage").checked = build.showSalvage !== false;
  $("prices").checked = build.showPrices !== false;
  const pr = state.prices;
  $("priceStatus").textContent = pr
    ? `Prices: ${pr.league ?? "current league"}, ${new Date(pr.generatedAt).toLocaleDateString()}. ` +
      `${pr.tiers.topCurrency.length + pr.tiers.goodCurrency.length} currency items and ` +
      `${pr.tiers.valuableUniqueBases.length} unique bases flagged.`
    : "No prices yet. They arrive once poe.ninja has data for the league.";
  if (document.activeElement !== $("chase")) $("chase").value = (build.highlightBaseTypes ?? []).join("\n");
  if (document.activeElement !== $("levelInput")) $("levelInput").value = build.characterLevel;

  renderBases();
  renderStatus();
  renderPhaseToggle();
  renderOverlay();
  if (libraryCache === null || libraryClass !== build.className) {
    libraryClass = build.className;
    renderLibrary();
  }
  schedulePreview();
}

let libraryCache = null;
let libraryClass = null;
async function renderLibrary() {
  const lib = await window.poe2.library(build.className);
  libraryCache = lib;
  const sel = $("library");
  const opt = (value, text) => {
    const o = document.createElement("option");
    o.value = value;
    o.textContent = text;
    return o;
  };
  const groups = [];
  const g1 = document.createElement("optgroup");
  g1.label = lib.group.length ? "Group builds" : "Group builds (none yet; add them to data/builds.json on GitHub)";
  lib.group.forEach((b) => g1.append(opt(b.source, b.label + (b.addedBy ? ` (from ${b.addedBy})` : ""))));
  groups.push(g1);
  const g0 = document.createElement("optgroup");
  g0.label = lib.planner.length ? "Build Planner folder (build files)" : "Build Planner folder (no .build files yet)";
  lib.planner.forEach((b) => g0.append(opt(b.source, b.label)));
  groups.unshift(g0);
  const g2 = document.createElement("optgroup");
  g2.label = lib.mine.length ? "My builds" : "My builds (your imports are saved here)";
  lib.mine.forEach((b) => g2.append(opt(b.source, b.label)));
  groups.push(g2);
  const total = lib.group.length + lib.mine.length + lib.planner.length;
  sel.replaceChildren(opt("", total ? "Pick a build to load…" : "No saved builds yet"), ...groups);
  const links = lib.find.map((f) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = f.site;
    b.title = `Open ${f.site} (${f.what}) in your browser. Copy a build link there and paste it above.`;
    b.addEventListener("click", () => window.poe2.openExternal(f.url));
    return b;
  });
  const folder = document.createElement("button");
  folder.type = "button";
  folder.textContent = "Build Planner folder";
  folder.title = "Open the folder where build files go (Documents\\My Games\\Path of Exile 2\\BuildPlanner). Build files saved there appear in this list.";
  folder.addEventListener("click", () => window.poe2.openBuildPlannerFolder());
  const wrap = $("findLinks");
  wrap.replaceChildren("Find builds: ");
  links.forEach((l, i) => wrap.append(...(i ? [" · ", l] : [l])));
  wrap.append(" · ", folder);
}

function renderClip(c) {
  const el = $("clipStatus");
  if (!state.overlay.itemCheck) {
    el.textContent = "Item check is off.";
    return;
  }
  if (!c) {
    el.textContent = "Waiting: nothing copied since the app started. Hover an item in game and press Ctrl+C.";
    return;
  }
  const when = new Date(c.at).toLocaleTimeString();
  if (c.error) el.textContent = `Last copy at ${when}: couldn't read the clipboard (${c.error}).`;
  else if (c.isItem) el.textContent = `Last copy at ${when}: an item ✓ (${c.preview})`;
  else el.textContent = `Last copy at ${when}: not an item, so no popup. It started with: "${c.preview}"`;
}

function renderOverlay() {
  renderClip(state.lastClip);
  $("itemCheck").checked = state.overlay.itemCheck;
  $("zoneReminders").checked = state.overlay.zoneReminders;
  if (document.activeElement !== $("hotkey")) $("hotkey").value = state.overlay.hotkey.replace("CommandOrControl", "Ctrl");
  const g = state.guide;
  $("guideSummary").textContent = g
    ? `${g.ascendancy ?? g.className} from ${g.from}: ${g.gear} gear slots, ${g.specs} tree stage${g.specs === 1 ? "" : "s"}, ${g.gems} gems. Tick things off in the guide as you go.`
    : "No guide yet. Import a build from Maxroll, pobb.in, pob.codes or a Path of Building code and save it; the guide lists its gear, passive tree and gems.";
  $("clearGuide").hidden = !g;
}

function currentPhaseId() {
  const lvl = build.characterLevel;
  return lvl <= 29 ? "early" : lvl <= 64 ? "campaign" : "endgame";
}

function renderPhaseToggle() {
  const active = previewPhase ?? currentPhaseId();
  $("previewPhase").replaceChildren(
    ...[["early", "Early"], ["campaign", "Late campaign"], ["endgame", "Maps"]].map(([id, label]) =>
      chip(label, id === active, () => {
        previewPhase = id;
        render();
      }),
    ),
  );
  $("previewPhase").classList.add("segmented", "small");
}

let previewTimer = null;
function schedulePreview() {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(renderPreview, 120);
}

const BEAMS = { Red: "#ff3b30", Yellow: "#ffd60a", Cyan: "#40e0ff", Brown: "#c47a2c", White: "#ffffff", Green: "#3ddc84" };
const RARITY_TEXT = { Normal: "#c8c8c8", Magic: "#8888ff", Rare: "#ffff77", Unique: "#af6025" };

async function renderPreview() {
  const res = await window.poe2.preview(build, previewPhase ?? currentPhaseId());
  const ground = $("ground");
  if (!res.ok) {
    ground.textContent = res.error;
    return;
  }
  ground.replaceChildren(
    ...res.results.map(({ item, shown, comment, style }) => {
      const drop = document.createElement("div");
      drop.className = "drop" + (shown ? "" : " hidden");
      const label = document.createElement("div");
      label.className = "label";
      label.textContent = item.label;
      label.style.color = style.text ?? RARITY_TEXT[item.Rarity];
      if (style.background) label.style.background = style.background;
      if (style.border) label.style.borderColor = style.border;
      // Game font sizes run about 18-45; scale them to fit the window.
      label.style.fontSize = `${Math.round(style.fontSize * 0.42)}px`;
      if (shown && style.beam) {
        const beam = document.createElement("span");
        beam.className = "beam";
        beam.style.background = BEAMS[style.beam] ?? "#fff";
        label.append(beam);
      }
      const why = document.createElement("div");
      why.className = "why";
      if (!shown) {
        why.textContent = `Hidden: ${comment}`;
      } else {
        if (style.sound) {
          const t = document.createElement("span");
          t.className = "tag";
          t.textContent = "sound";
          why.append(t);
        }
        why.append(comment);
      }
      drop.append(label, why);
      return drop;
    }),
  );
}

// Suggestions for chase bases, from the wiki data, for the chosen weapon types.
function renderBases() {
  const gd = state.gameData;
  const status = $("dataStatus");
  if (!gd) {
    $("baseList").replaceChildren();
    $("baseInput").placeholder = "Type an exact base name…";
    status.textContent = "Item data: built-in names only (no wiki data yet).";
    return;
  }
  const options = build.weaponClasses
    .flatMap((c) => (gd.bases[c] ?? []).map((b) => ({ ...b, cls: c })))
    .sort((a, b) => a.dropLevel - b.dropLevel || a.name.localeCompare(b.name))
    .map((b) => {
      const o = document.createElement("option");
      o.value = b.name;
      o.label = `${b.cls}, drops from level ${b.dropLevel}`;
      return o;
    });
  $("baseList").replaceChildren(...options);
  $("baseInput").placeholder = options.length
    ? "Start typing a base for your weapons…"
    : "Type an exact base name…";
  const when = new Date(gd.generatedAt).toLocaleDateString();
  status.textContent = `Item data: ${gd.source}, updated ${when}.`;
}

function addBase() {
  const name = $("baseInput").value.trim();
  if (!name) return;
  const list = build.highlightBaseTypes ?? [];
  if (!list.includes(name)) build.highlightBaseTypes = [...list, name];
  $("baseInput").value = "";
  render();
}

function setResult(text, kind) {
  const r = $("result");
  r.textContent = text;
  r.className = "result" + (kind ? " " + kind : "");
}

$("salvage").addEventListener("change", (e) => {
  build.showSalvage = e.target.checked;
  schedulePreview();
});
$("prices").addEventListener("change", (e) => {
  build.showPrices = e.target.checked;
  schedulePreview();
});

function setImportMsg(text, kind) {
  const m = $("importMsg");
  m.hidden = !text;
  m.textContent = text;
  m.className = "importmsg" + (kind ? " " + kind : "");
}

$("importBtn").addEventListener("click", async () => {
  $("importBtn").disabled = true;
  setImportMsg("Reading build…");
  try {
    const res = await window.poe2.importBuild($("importInput").value);
    if (!res.ok) {
      setImportMsg(res.error, "err");
      return;
    }
    const keepLevel = res.build.className === build.className ? build.characterLevel : 1;
    build = { ...res.build, characterLevel: keepLevel };
    previewPhase = null;
    $("importInput").value = "";
    const guideNote = res.guideSummary ? ` Build guide: ${res.guideSummary}.` : "";
    const extras = res.build.highlightBaseTypes.length ? `, chase bases ${res.build.highlightBaseTypes.join(", ")}` : "";
    setImportMsg(
      `Loaded ${build.className} / ${build.ascendancy} from ${res.from}: ` +
        `${build.weaponClasses.join(", ") || "no weapons found"}${extras}.${guideNote} Check it over, then press Save.`,
      "ok",
    );
    render();
  } finally {
    $("importBtn").disabled = false;
  }
});
$("importInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") $("importBtn").click();
});

$("shareBtn").addEventListener("click", async () => {
  const code = await window.poe2.shareBuild(build);
  setImportMsg(`Copied your build code. Paste it to your friends; they paste it in the box above. (${code.length} characters)`, "ok");
});
$("chase").addEventListener("input", (e) => {
  build.highlightBaseTypes = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean);
  schedulePreview();
});
$("levelInput").addEventListener("change", (e) => {
  const v = Math.min(100, Math.max(1, Number(e.target.value) || 1));
  build.characterLevel = v;
  render();
});

$("save").addEventListener("click", async () => {
  $("save").disabled = true;
  try {
    const res = await window.poe2.saveBuild(build);
    if (res.ok) {
      state = res.state;
      build = structuredClone(state.build);
      setResult(`Saved to ${res.path}`, "ok");
      renderLibrary();
      $("howto").hidden = false;
      render();
    } else {
      setResult(res.error, "err");
    }
  } finally {
    $("save").disabled = false;
  }
});

$("addBase").addEventListener("click", addBase);
$("baseInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addBase();
});

window.addEventListener("focus", () => renderLibrary());
$("library").addEventListener("change", (e) => {
  if (!e.target.value) return;
  $("importInput").value = e.target.value;
  e.target.value = "";
  $("importBtn").click();
});
$("zoneReminders").addEventListener("change", async (e) => {
  state = await window.poe2.overlaySettings({ zoneReminders: e.target.checked });
});
$("itemCheck").addEventListener("change", async (e) => {
  state = await window.poe2.overlaySettings({ itemCheck: e.target.checked });
});
$("hotkey").addEventListener("change", async (e) => {
  const key = e.target.value.trim().replace(/^Ctrl\b/i, "CommandOrControl");
  if (key) state = await window.poe2.overlaySettings({ hotkey: key });
  render();
});
$("tryCheck").addEventListener("click", () => window.poe2.tryItemCheck());
window.poe2.onClip((c) => {
  state.lastClip = c;
  renderClip(c);
});
$("showGuide").addEventListener("click", () => window.poe2.showGuide(true));
$("clearGuide").addEventListener("click", async () => {
  state = await window.poe2.clearGuide();
  render();
});

$("findLog").addEventListener("click", async () => {
  state = await window.poe2.pickLog();
  render();
});
$("openFolder").addEventListener("click", () => window.poe2.openFilterFolder());

// Level-ups from the game log arrive here.
window.poe2.onState((next) => {
  const levelChanged = next.build.characterLevel !== build.characterLevel;
  state = next;
  build.characterLevel = next.build.characterLevel;
  render();
  if (levelChanged && next.lastWritten) {
    setResult(`Level ${build.characterLevel}: filter is up to date.`, "ok");
  }
});

(async () => {
  state = await window.poe2.getState();
  build = structuredClone(state.build);
  if (state.filterExists) {
    setResult(`Filter saved at ${state.filterPath}`, "ok");
    $("howto").hidden = false;
  }
  render();
})();
