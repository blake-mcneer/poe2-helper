// Shows one item check result. The main process positions and hides it.
window.poe2.onItemResult((r) => {
  const { item } = r;
  document.getElementById("card").className = `card ${r.verdict}`;
  document.getElementById("item").textContent = [
    item.rarity,
    item.name,
    item.baseType,
    item.itemLevel ? `ilvl ${item.itemLevel}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  document.getElementById("headline").textContent = r.headline;
  document.getElementById("reasons").replaceChildren(
    ...r.reasons.slice(0, 5).map((text) => {
      const li = document.createElement("li");
      li.textContent = text;
      return li;
    }),
  );
});

// Modifier ratings: tier, range and roll, coloured by tier; a star when the
// modifier matters for the build (gold when it's one the build guide targets).
window.poe2.onItemResult((r) => {
  const box = document.getElementById("mods");
  const rows = document.getElementById("modrows");
  if (!r.mods?.length) {
    box.hidden = true;
    return;
  }
  box.hidden = false;
  document.getElementById("modsum").textContent = r.ratingSummary ?? "";
  rows.replaceChildren(
    ...r.mods.slice(0, 8).map((m) => {
      const row = document.createElement("div");
      row.className = `mod ${m.quality}${m.forBuild ? " build" : ""}`;
      const tier = document.createElement("span");
      tier.className = `t ${m.quality}`;
      tier.textContent = m.tier ? `T${m.tier}` : "?";
      tier.title = m.tier ? `Tier ${m.tier} of ${m.tiers} (${m.kind})` : m.kind;
      const text = document.createElement("span");
      text.className = "mt";
      text.textContent = m.line.replace(/\([-+]?\d+(?:\.\d+)?-[-+]?\d+(?:\.\d+)?\)/g, "");
      const meta = document.createElement("span");
      meta.className = "mr";
      const roll = m.roll === null || m.roll === undefined ? "" : ` · ${Math.round(m.roll * 100)}%`;
      meta.textContent = `${m.range}${roll}`;
      meta.title = m.best ? `Best tier: ${m.best} (item level ${m.bestLevel}+)` : "";
      const star = document.createElement("span");
      star.className = "star" + (m.forGuide ? " guide" : "");
      star.textContent = m.forBuild ? "★" : "";
      star.title = m.forGuide ? "A modifier your build guide targets" : m.forBuild ? "Useful for your build" : "";
      row.append(star, tier, text, meta);
      return row;
    }),
  );
});
