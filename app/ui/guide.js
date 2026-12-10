// The build guide overlay: what to take on the tree, what gear to look for,
// which gems to use, and what loot to keep for crafting.

const $ = (id) => document.getElementById(id);
let data = null;
let tab = "tree";

function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
  return e;
}

function checkRow(kind, id, title, detail, extra) {
  const done = !!data.progress?.[kind]?.[id];
  const box = el("input", { type: "checkbox", checked: done });
  const row = el("label", { className: "row" + (done ? " done" : "") }, box, el("div", {}, el("div", { className: "t" }, title, extra), detail ? el("div", { className: "d" }, detail) : null));
  box.addEventListener("change", async () => {
    data = await window.poe2.guideToggle(kind, id);
    render();
  });
  return row;
}

function progressLine(done, total, noun) {
  return el("div", { className: "progress" }, el("b", { textContent: `${done} of ${total}` }), ` ${noun} done`);
}

function renderTree() {
  const { guide, spec } = data;
  const parts = [];
  if (guide.specs.length > 1) {
    const select = el("select");
    guide.specs.forEach((s, i) => {
      const label = `${s.title}${i === data.autoSpecIndex ? " (your level)" : ""}`;
      select.append(el("option", { value: String(i), textContent: label, selected: i === data.specIndex }));
    });
    select.addEventListener("change", async () => {
      data = await window.poe2.guideSpec(Number(select.value) === data.autoSpecIndex ? null : Number(select.value));
      render();
    });
    parts.push(select);
  }
  if (!spec) return [el("div", { className: "empty", textContent: "This build has no passive tree." })];
  if (!data.treeLoaded || !spec.nodes.length) {
    parts.push(el("div", { className: "empty", textContent: `This tree has ${spec.nodeCount} points, but node names aren't available yet for its tree version. They arrive once Path of Building adds the 1.0 tree.` }));
    return parts;
  }
  const done = spec.nodes.filter((n) => data.progress.nodes?.[n.id]).length;
  parts.push(progressLine(done, spec.nodes.length, "key nodes"));
  // Unticked first, so the next thing to take is at the top.
  const sorted = [...spec.nodes].sort((a, b) => !!data.progress.nodes?.[a.id] - !!data.progress.nodes?.[b.id]);
  let lastGroup = null;
  for (const n of sorted) {
    const isDone = !!data.progress.nodes?.[n.id];
    const group = isDone ? "Done" : n.ascendancy ? `Ascendancy: ${n.ascendancy}` : n.kind === "keystone" ? "Keystones" : "Notables";
    if (group !== lastGroup) {
      parts.push(el("div", { className: "group", textContent: group }));
      lastGroup = group;
    }
    const tag = n.kind === "keystone" ? el("span", { className: "kind keystone", textContent: "keystone" }) : null;
    parts.push(checkRow("nodes", n.id, n.name, n.stats.join(" · "), tag));
  }
  parts.push(el("div", { className: "tip", textContent: `Plus ${Math.max(0, spec.nodeCount - spec.nodes.length)} small travel nodes on the way. Tick nodes as you take them in game.` }));
  return parts;
}

function renderGear() {
  const gear = data.guide.gear;
  if (!gear.length) return [el("div", { className: "empty", textContent: "This build lists no gear." })];
  const done = gear.filter((g) => data.progress.gear?.[g.slot]).length;
  const parts = [progressLine(done, gear.length, "slots")];
  for (const g of gear) {
    const what = g.rarity === "UNIQUE" ? `${g.title} (unique, ${g.base})` : `${g.rarity === "RARE" ? "Rare" : g.rarity.toLowerCase()} ${g.base}`;
    const detail = g.rarity === "UNIQUE" ? null : g.mods.slice(0, 4).join(" · ");
    parts.push(checkRow("gear", g.slot, `${g.slot}: ${what}`, detail));
  }
  parts.push(el("div", { className: "tip", innerHTML: "Press <b>Ctrl+C</b> on an item in game to check it against these." }));
  return parts;
}

function renderGems() {
  const skills = data.guide.skills;
  if (!skills.length) return [el("div", { className: "empty", textContent: "This build lists no gems." })];
  const all = skills.flatMap((s) => s.gems);
  const done = all.filter((g) => data.progress.gems?.[g.name]).length;
  const parts = [progressLine(done, all.length, "gems")];
  for (const s of skills) {
    parts.push(el("div", { className: "group", textContent: s.label }));
    for (const g of s.gems) {
      const tag = g.support ? el("span", { className: "kind support", textContent: "support" }) : null;
      parts.push(checkRow("gems", g.name, g.name, null, tag));
    }
  }
  return parts;
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function renderLoot() {
  const bases = [...new Set(data.guide.gear.filter((g) => g.rarity !== "UNIQUE" && g.base).map((g) => g.base))];
  return [
    el("div", { className: "group", textContent: "Keep for crafting" }),
    el("div", { className: "tip", innerHTML: bases.length ? `High item level (79+) normal or magic: <b>${bases.map(esc).join("</b>, <b>")}</b>` : "High item level bases of your weapon type." }),
    el("div", { className: "group", textContent: "Break down (salvage bench)" }),
    el("div", { className: "tip", innerHTML: "Normal or magic gear with <b>quality</b> gives quality currency. Gear with <b>sockets</b> gives Artificer's shards for adding sockets." }),
    el("div", { className: "group", textContent: "Check before selling" }),
    el("div", { className: "tip", innerHTML: "Rare rings, amulets and belts, and anything the filter marks red or gold. Copy it with <b>Ctrl+C</b> for a quick verdict." }),
  ];
}

function render() {
  const body = $("body");
  if (!data?.guide) {
    $("title").textContent = "Build guide";
    $("sub").textContent = "";
    body.replaceChildren(el("div", { className: "empty", innerHTML: "No build guide yet.<br><br>In PoE2 Helper, paste a build link from <b>Maxroll</b>, <b>pobb.in</b> or <b>pob.codes</b> (or a Path of Building code), press Import, then Save." }));
    return;
  }
  $("title").textContent = `${data.guide.ascendancy ?? data.guide.className}`;
  $("sub").textContent = `Lv ${data.level}`;
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  const content = { tree: renderTree, gear: renderGear, gems: renderGems, loot: renderLoot }[tab]();
  const scroll = body.scrollTop;
  body.replaceChildren(...content);
  body.scrollTop = scroll;
}

document.querySelectorAll(".tabs button").forEach((b) =>
  b.addEventListener("click", () => {
    tab = b.dataset.tab;
    $("body").scrollTop = 0;
    render();
  }),
);
$("close").addEventListener("click", () => window.poe2.showGuide(false));
window.poe2.onGuide((g) => {
  data = g;
  render();
});
(async () => {
  data = await window.poe2.guideState();
  render();
})();
