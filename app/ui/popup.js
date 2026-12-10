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
