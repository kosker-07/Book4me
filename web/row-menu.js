// UI-COMPACT-1 (#1412): one "⋯" menu per table row. A plain <details>, no dependency, no inline style attribute (CSP style-src 'self': position is set through the CSSOM).
// Every item keeps its own button, label and data-testid, so every action stays reachable. Enter / Space opens, Escape closes and gives the focus back, a click outside closes.
// The open list is moved to <body> while it is open: cards use backdrop-filter, which would make a position:fixed child relative to the card instead of the screen.
let wired = false;
const owners = new Set();
function close(details) { if (!details.open) return; details.open = false; }
function closeAll(except) {
  for (const d of owners) { if (!d.isConnected) { d._pop.remove(); owners.delete(d); } else if (d !== except && d.open) d.open = false; }
}
function wire() {
  if (wired) return; wired = true;
  document.addEventListener("click", (e) => closeAll(e.target instanceof Element ? e.target.closest("details.rowmenu") : null));
  document.addEventListener("keydown", (e) => { if (e.key !== "Escape") return; for (const d of owners) if (d.open) { d.open = false; d.querySelector("summary")?.focus(); break; } });
  window.addEventListener("resize", () => closeAll());
  // a user scroll (wheel / touch) outside the list closes it; a programmatic scroll (focus, scrollIntoView before a click) does not
  for (const type of ["wheel", "touchmove"]) document.addEventListener(type, (e) => { if (!(e.target instanceof Element) || !e.target.closest(".rowmenu-pop")) closeAll(); }, { passive: true });
}
export function rowMenu(items, { label = "İşlemler", testid } = {}) {
  wire();
  const details = document.createElement("details"); details.className = "rowmenu";
  const summary = document.createElement("summary"); summary.textContent = "⋯"; summary.title = label; summary.setAttribute("aria-label", label); summary.className = "rowmenu-btn"; if (testid) summary.dataset.testid = testid;
  const pop = document.createElement("div"); pop.className = "rowmenu-pop"; pop.setAttribute("role", "menu"); pop.hidden = true;
  for (const item of items) { item.setAttribute("role", "menuitem"); item.classList.add("rowmenu-item"); pop.append(item); }
  pop.addEventListener("click", () => close(details));
  details._pop = pop; owners.add(details);
  details.addEventListener("toggle", () => {
    if (!details.open) { pop.hidden = true; details.append(pop); return; }
    closeAll(details);
    document.body.append(pop); pop.hidden = false;
    const r = summary.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8)) + "px";
    pop.style.top = (r.bottom + 4 + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 4) : r.bottom + 4) + "px";
    pop.querySelector("button")?.focus();
  });
  details.append(summary, pop);
  return details;
}
