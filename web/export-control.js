// UI-EXPORT-1 (#889, S1-115 / S1.11): ONE Download control for every report and list screen.
// It asks the server's export layer (REP-EXPORT-1: `?format=csv|xlsx|pdf` on the list route) for the file, sending the SAME filters the
// screen shows. The server answers 403 for a role without the export right and 413 EXPORT_TOO_LARGE for more than the row cap; both are
// shown as a plain note, never a broken file. No innerHTML: every label is a text node.
import { t } from "./i18n.js";

const EXT = { xlsx: "xlsx", csv: "csv", pdf: "pdf" };

/** Query string of the current filters: empty values are left out, like the server's exportFilters(). */
export function exportQuery(params = {}, format) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && String(v) !== "") q.set(k, String(v));
  q.set("format", format);
  return q.toString();
}

/**
 * exportControl({ path, params, name, formats, download, message, errText, host })
 *  path     the list route, e.g. "/api/finance/ledger"
 *  params   () => object of the current filters, sort and columns (read at click time, never cached)
 *  name     file name without extension
 *  formats  ["xlsx","csv"] by default; reports add "pdf"
 *  download (url, filename) => Promise, the app's authenticated downloader
 *  local    optional { active: () => bool, csv: () => void }: the screen's browser-side filter panel. While a panel filter the server cannot
 *           take is active, CSV downloads exactly the rows on screen and Excel / PDF are disabled with a one-line note (#889 REJ-FIX, S1-115).
 *           The screen calls box.refresh() when its panel changes.
 */
export function exportControl({ path, params = () => ({}), name = "bed4book-export", formats = ["xlsx", "csv"], download, message = () => {}, errText = (e) => String(e?.message ?? e), testid = "export-control", local = null }) {
  const box = document.createElement("div");
  box.className = "export-control"; box.dataset.testid = testid; box.setAttribute("role", "group"); box.setAttribute("aria-label", t("exp.download"));
  const label = document.createElement("span"); label.className = "export-label muted small"; label.textContent = t("exp.download");
  box.append(label);
  for (const f of formats) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "ghost export-btn"; b.dataset.testid = "export-" + f; b.textContent = t("exp." + f);
    b.addEventListener("click", async () => {
      if (local?.active()) { if (f === "csv") local.csv(); return; } // the rows on screen, never the wider server file
      b.disabled = true; message("");
      try { await download(path + "?" + exportQuery(params(), f), name + "." + EXT[f]); }
      catch (e) {
        const code = e?.code ?? "";
        message(code === "EXPORT_TOO_LARGE" || e?.status === 413 ? t("exp.tooLarge") : e?.status === 403 ? t("exp.forbidden") : errText(e));
      } finally { b.disabled = false; }
    });
    box.append(b);
  }
  const note = document.createElement("small"); note.className = "muted export-note"; note.dataset.testid = testid + "-note"; note.hidden = true;
  box.append(note);
  box.refresh = () => {
    const on = !!local?.active();
    for (const b of box.querySelectorAll("button.export-btn")) if (b.dataset.testid !== "export-csv") b.disabled = on;
    note.hidden = !on; note.textContent = on ? t("exp.panelOnly") : "";
  };
  box.refresh();
  return box;
}
