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
    if (g.hints?.length && !data.progress.gear?.[g.slot]) {
      parts.push(el("div", { className: "hint", textContent: `Best tiers: ${g.hints.map((h) => `${h.text} (ilvl ${h.level}+)`).join(" · ")}` }));
    }
  }
  parts.push(el("div", { className: "tip", innerHTML: "Press <b>Ctrl+C</b> on an item in game to check it against these. The popup rates each modifier: <b>tier</b> (T1 is best), its <b>range</b>, how high it <b>rolled</b>, and a star when it matters for your build." }));
  return parts;
}

function renderCampaign() {
  const c = data.campaign;
  if (!c?.rewards?.length) return [el("div", { className: "empty", textContent: "Campaign data isn't loaded yet." })];
  const parts = [];
  if (c.zone) {
    parts.push(el("div", { className: "progress" }, "You're in ", el("b", { textContent: c.zone.name }), c.zone.act ? ` (Act ${c.zone.act}${c.zone.level ? `, area level ${c.zone.level}` : ""})` : ""));
  }
  const done = c.rewards.filter((r) => r.done).length;
  parts.push(progressLine(done, c.rewards.length, "permanent rewards"));
  const here = c.rewards.filter((r) => r.here && !r.done);
  if (here.length) {
    parts.push(el("div", { className: "group", textContent: "In this zone" }));
    for (const r of here) parts.push(checkRow("rewards", r.id, r.reward, `${r.from}, ${r.area}`));
  }
  const open = c.rewards.filter((r) => !r.done && !r.here);
  const currentAct = c.zone?.act;
  const acts = [...new Set(open.map((r) => r.act))].sort((a, b) => (a === currentAct ? -1 : b === currentAct ? 1 : a - b));
  for (const act of acts) {
    parts.push(el("div", { className: "group", textContent: `Act ${act}${act === currentAct ? " (you're here)" : ""}` }));
    for (const r of open.filter((x) => x.act === act)) parts.push(checkRow("rewards", r.id, r.reward, `${r.from}, ${r.area}`));
  }
  const finished = c.rewards.filter((r) => r.done);
  if (finished.length) {
    parts.push(el("div", { className: "group", textContent: "Done" }));
    for (const r of finished) parts.push(checkRow("rewards", r.id, r.reward, null));
  }
  parts.push(el("div", { className: "tip", textContent: "When you enter a zone with a reward you haven't ticked, a reminder pops up by your cursor." }));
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
      const info = g.info;
      const bits = [];
      if (info?.tier) bits.push(`Uncut gem tier ${info.tier}`);
      if (info?.tags) bits.push(info.tags);
      if (info?.weapons) {
        const plural = (w) => ({ Staff: "Staves", Quarterstaff: "Quarterstaves", "Talisman": "Talismans" })[w] ?? (w.endsWith("s") ? w : `${w}s`);
        const ok = info.weapons.split(/,\s*/).some((w) => (data.weaponClasses ?? []).includes(plural(w.trim())));
        bits.push(`Needs: ${info.weapons}${ok ? "" : " (not your weapon type!)"}`);
      }
      parts.push(checkRow("gems", g.name, g.name, bits.join(" · ") || null, tag));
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
  document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  $("sub").textContent = data ? `Lv ${data.level}` : "";
  if (!data?.guide && tab !== "campaign") {
    $("title").textContent = "Build guide";
    body.replaceChildren(el("div", { className: "empty", innerHTML: "No build guide yet.<br><br>In PoE2 Helper, pick a build from the library or paste a build link from <b>Maxroll</b>, <b>pobb.in</b> or <b>pob.codes</b> (or a Path of Building code), press Import, then Save.<br><br>The <b>Campaign</b> tab works without a build." }));
    return;
  }
  $("title").textContent = data.guide ? `${data.guide.ascendancy ?? data.guide.className}` : "Campaign";
  const content = { campaign: renderCampaign, tree: renderTree, gear: renderGear, gems: renderGems, loot: renderLoot }[tab]();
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
  // Campaign first while leveling without a build; tree otherwise.
  if (!data?.guide || (data.level < 65 && data.campaign?.open)) tab = "campaign";
  render();
})();
