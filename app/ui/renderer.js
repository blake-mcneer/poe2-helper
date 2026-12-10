// The window's logic. Talks to the main process only through window.poe2.

const $ = (id) => document.getElementById(id);
const STRICT_HINTS = {
  soft: "Hides nothing. Good for your first playthrough.",
  regular: "Hides plain gear you can't use once it stops mattering: off-build normal items late in the campaign, all normal and magic gear in maps.",
  strict: "Also hides magic off-build gear in the campaign and off-build rares in maps. Keeps the screen clean.",
};

let state = null;
let build = null;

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
  if (document.activeElement !== $("chase")) $("chase").value = (build.highlightBaseTypes ?? []).join("\n");
  if (document.activeElement !== $("levelInput")) $("levelInput").value = build.characterLevel;

  renderBases();
  renderStatus();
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

$("salvage").addEventListener("change", (e) => (build.showSalvage = e.target.checked));
$("chase").addEventListener("input", (e) => {
  build.highlightBaseTypes = e.target.value.split("\n").map((s) => s.trim()).filter(Boolean);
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
