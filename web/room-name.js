// UI-DENSITY-1 step 3a (#1577, S1.34 / S1-381): a room is shown by its room TYPE only on every screen. Until the server stores the split name (#1580)
// the type is the contract text before the first "("; the full contract text stays available on hover (title) and in the room detail / edit form.
export const roomType = (name) => { const full = String(name ?? "").trim(); const cut = full.split("(")[0].trim(); return cut || full; };
// a text node holder for a room: short type as text, the full contract text as title when it differs
export const roomLabel = (el, name) => { const full = String(name ?? "").trim(); el.textContent = roomType(full); if (full && full !== el.textContent) el.title = full; return el; };
