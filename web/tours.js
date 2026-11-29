// UI-TOUR-1 (#1191) part 1: tour product loading (spec S1.29), the twin of the transfer contract screen (#905). Product & Contracts (operator) and My Products (DMC).
// Three tabs: Tours (list, sale open toggle) | Tour form (pick-up points, price periods with child bands, cancellation terms) | Excel upload (preview with a row error list, confirm).
// Contract of #1189: GET|POST /api/admin/tours, GET|PUT /api/admin/tours/:id, POST /api/tours/import/preview, POST /api/tours/import/:id/confirm, GET /api/tours/imports.
// Money is a string, sent as typed; the server validates. A failing call says so, nothing is invented; "specialOffer" is only ever drawn from the API flag.
import { t } from "./i18n.js";
import { specialOfferSeal } from "./seal.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const field = (label, control) => { const l = make("label"); l.append(make("span", label), control); return l; };
const input = (name, type = "text", testid, value) => { const i = make("input"); i.name = name; i.type = type; if (testid) i.dataset.testid = testid; if (value !== undefined && value !== null) i.value = value; return i; };
const button = (text, testid, cls = "ghost") => { const b = make("button", text, cls); b.type = "button"; if (testid) b.dataset.testid = testid; return b; };
const code = (e) => e?.code || e?.message || "ERROR";
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("tour.error." + code(e), t("tour.error.generic"));
const blankTour = () => ({ name: "", regionId: "", durationMinutes: 240, languages: [], minPax: 1, pickupPoints: [], periods: [], cancellation: [], saleOpen: false });

async function upload(file) {
  const res = await fetch("/api/tours/import/preview", { method: "POST", body: file, cache: "no-store", credentials: "same-origin",
    headers: { "Content-Type": "application/octet-stream", "X-Requested-With": "bed4book", "X-File-Name": encodeURIComponent(file.name).slice(0, 200) } });
  let data = {}; try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) { const e = new Error(data.error || "HTTP_" + res.status); e.code = data.error || "HTTP_" + res.status; throw e; }
  return data;
}

export async function tourContracts({ view, api, message }) {
  const page = make("section", undefined, "tour-page card"); page.dataset.testid = "tour-contracts";
  page.append(make("h2", t("tour.title")));
  const tabs = make("div", undefined, "product-tabs"); tabs.setAttribute("role", "tablist");
  const body = make("div", undefined, "tour-body"); page.append(tabs, body); view().append(page);
  const say = (e) => message(errorText(e));
  let editing = null; // tour being edited (null = new)
  const buttons = new Map();
  const show = (id) => { for (const [k, b] of buttons) { b.setAttribute("aria-selected", String(k === id)); b.tabIndex = k === id ? 0 : -1; } body.replaceChildren(); return ({ list, form, excel })[id](body); };

  // ---------- list ----------
  async function list(root) {
    let items;
    try { items = (await api("/api/admin/tours")).items ?? []; }
    catch (e) { const p = make("p", e?.status === 404 ? t("tour.notConnected") : errorText(e), "crm-note"); p.dataset.testid = "tour-muted"; root.append(p); return; }
    if (!items.length) { root.append(make("p", t("tour.none"), "crm-note")); return; }
    const table = make("table", undefined, "list"); table.dataset.testid = "tour-list"; const head = make("tr");
    for (const k of ["name", "region", "duration", "languages", "minPax", "sale", "actions"]) head.append(make("th", t("tour.col." + k)));
    table.append(head);
    for (const x of items) {
      const row = make("tr"); row.dataset.testid = "tour-row-" + x.id;
      const name = make("td", x.name); const seal = specialOfferSeal(x); if (seal) name.append(" ", seal);
      row.append(name, make("td", x.regionId ?? ""), make("td", x.durationMinutes ?? ""), make("td", (x.languages ?? []).join(", ")), make("td", x.minPax ?? ""), make("td", t(x.saleOpen ? "tour.saleOpen" : "tour.saleClosed")));
      const actions = make("td"); const edit = button(t("tour.edit"), "tour-edit-" + x.id), toggle = button(t(x.saleOpen ? "tour.closeSale" : "tour.openSale"), "tour-sale-" + x.id);
      edit.addEventListener("click", async () => { try { editing = await api("/api/admin/tours/" + encodeURIComponent(x.id)); show("form"); } catch (e) { say(e); } });
      toggle.addEventListener("click", async () => { try { const full = await api("/api/admin/tours/" + encodeURIComponent(x.id)); await api("/api/admin/tours/" + encodeURIComponent(x.id), { method: "PUT", body: { ...full, saleOpen: !x.saleOpen } }); message(t("tour.saved")); show("list"); } catch (e) { say(e); } });
      actions.append(edit, toggle); row.append(actions); table.append(row);
    }
    const scroll = make("div", undefined, "scroll"); scroll.append(table); root.append(scroll);
  }

  // ---------- form ----------
  function form(root) {
    const tour = structuredClone(editing ?? blankTour());
    const f = make("form", undefined, "tour-form"); f.dataset.testid = "tour-form";
    const name = input("name", "text", "tour-name", tour.name); name.required = true; name.maxLength = 200;
    const region = input("regionId", "text", "tour-region", tour.regionId);
    const duration = input("durationMinutes", "number", "tour-duration", tour.durationMinutes); duration.min = "1";
    const langs = input("languages", "text", "tour-languages", (tour.languages ?? []).join(", "));
    const minPax = input("minPax", "number", "tour-minpax", tour.minPax); minPax.min = "1";
    const sale = input("saleOpen", "checkbox", "tour-saleopen"); sale.checked = !!tour.saleOpen;
    const saleLabel = make("label"); saleLabel.append(sale, make("span", t("tour.saleOpenLabel")));
    const top = make("div", undefined, "tour-fields");
    top.append(field(t("tour.col.name"), name), field(t("tour.col.region"), region), field(t("tour.col.duration"), duration), field(t("tour.col.languages"), langs), field(t("tour.col.minPax"), minPax), saleLabel);
    f.append(top);

    // a small repeatable-rows editor: rows are kept in `tour` and redrawn
    const group = (title, key, blank, columns, testid) => {
      const box = make("fieldset", undefined, "tour-group"); box.dataset.testid = testid; box.append(make("legend", title));
      const rows = make("div"); const add = button(t("tour.add"), testid + "-add");
      const draw = () => { rows.replaceChildren(); (tour[key] ??= []).forEach((r, i) => {
        const line = make("div", undefined, "tour-line"); line.dataset.testid = `${testid}-${i}`;
        for (const [prop, label, type] of columns) { const c = input(prop, type, `${testid}-${i}-${prop}`, r[prop]); c.setAttribute("aria-label", label); c.placeholder = label; c.addEventListener("input", () => { r[prop] = type === "number" ? c.value : c.value; }); line.append(c); }
        if (key === "periods") line.append(childBands(r, i));
        const del = button(t("tour.remove"), `${testid}-${i}-remove`); del.addEventListener("click", () => { tour[key].splice(i, 1); draw(); }); line.append(del); rows.append(line);
      }); };
      add.addEventListener("click", () => { (tour[key] ??= []).push(structuredClone(blank)); draw(); });
      box.append(rows, add); draw(); return box;
    };
    const childBands = (period, pi) => {
      const wrap = make("div", undefined, "tour-bands"); const list2 = make("div"); const add = button(t("tour.addBand"), `tour-period-${pi}-band-add`);
      const draw = () => { list2.replaceChildren(); (period.childBands ??= []).forEach((b, bi) => { const line = make("div", undefined, "tour-line");
        for (const [prop, label] of [["minAge", t("tour.minAge")], ["maxAge", t("tour.maxAge")], ["price", t("tour.bandPrice")]]) { const c = input(prop, prop === "price" ? "text" : "number", `tour-period-${pi}-band-${bi}-${prop}`, b[prop]); c.placeholder = label; c.setAttribute("aria-label", label); c.addEventListener("input", () => { b[prop] = c.value; }); line.append(c); }
        const del = button(t("tour.remove"), `tour-period-${pi}-band-${bi}-remove`); del.addEventListener("click", () => { period.childBands.splice(bi, 1); draw(); }); line.append(del); list2.append(line); }); };
      add.addEventListener("click", () => { (period.childBands ??= []).push({ minAge: "", maxAge: "", price: "" }); draw(); }); wrap.append(list2, add); draw(); return wrap;
    };
    f.append(
      group(t("tour.pickups"), "pickupPoints", { hotelId: "", regionId: "", time: "09:00" }, [["hotelId", t("tour.hotelId"), "text"], ["regionId", t("tour.regionId"), "text"], ["time", t("tour.time"), "time"]], "tour-pickups"),
      group(t("tour.periods"), "periods", { from: "", to: "", currency: "EUR", adult: "", infant: "", childBands: [] }, [["from", t("tour.from"), "date"], ["to", t("tour.to"), "date"], ["currency", t("tour.currency"), "text"], ["adult", t("tour.adult"), "text"], ["infant", t("tour.infant"), "text"]], "tour-periods"),
      group(t("tour.cancellation"), "cancellation", { daysBefore: "", feePct: "" }, [["daysBefore", t("tour.daysBefore"), "number"], ["feePct", t("tour.feePct"), "text"]], "tour-cancellation"),
    );
    const save = make("button", t("tour.save"), "primary"); save.type = "submit"; save.dataset.testid = "tour-save"; f.append(save);
    f.addEventListener("submit", async (event) => {
      event.preventDefault();
      const clean = (r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v === "" ? null : v]));
      const payload = { ...tour, name: name.value.trim(), regionId: region.value.trim() || null, durationMinutes: Number(duration.value), minPax: Number(minPax.value), saleOpen: sale.checked,
        languages: langs.value.split(",").map((x) => x.trim()).filter(Boolean),
        pickupPoints: (tour.pickupPoints ?? []).map(clean), cancellation: (tour.cancellation ?? []).map((r) => ({ daysBefore: Number(r.daysBefore), feePct: r.feePct })),
        periods: (tour.periods ?? []).map((p) => ({ ...clean(p), childBands: (p.childBands ?? []).map((b) => ({ minAge: Number(b.minAge), maxAge: Number(b.maxAge), price: b.price })) })) };
      delete payload.id; delete payload.specialOffer; // the server owns the id and the seal
      try {
        if (editing?.id) await api("/api/admin/tours/" + encodeURIComponent(editing.id), { method: "PUT", body: payload }); else await api("/api/admin/tours", { method: "POST", body: payload });
        message(t("tour.saved")); editing = null; show("list");
      } catch (e) { say(e); }
    });
    root.append(f);
  }

  // ---------- Excel ----------
  function excel(root) {
    root.append(make("p", t("tour.load.lead"), "crm-note"));
    const file = input("file", "file", "tour-file"); file.accept = ".xlsx";
    const go = button(t("tour.load.preview"), "tour-preview", "primary"); go.disabled = true; file.addEventListener("change", () => { go.disabled = !file.files?.length; });
    const result = make("div"); result.dataset.testid = "tour-preview-result"; const history = make("section"); history.dataset.testid = "tour-imports";
    root.append(field(t("tour.load.file"), file), go, result, history);
    const loadHistory = async () => { try { const items = (await api("/api/tours/imports")).items ?? []; history.replaceChildren(make("h3", t("tour.load.history")));
      if (!items.length) { history.append(make("p", t("tour.load.noHistory"), "crm-note")); return; }
      const ul = make("ul"); for (const i of items) ul.append(make("li", `${i.file_name ?? i.fileName ?? ""} · ${i.status ?? ""} · ${String(i.created_at ?? i.createdAt ?? "").slice(0, 10)}`)); history.append(ul); }
      catch { history.replaceChildren(make("p", t("tour.notConnected"), "crm-note")); } };
    go.addEventListener("click", async () => {
      message(""); result.replaceChildren();
      try {
        const data = await upload(file.files[0]); const box = make("div");
        box.append(make("h3", t("tour.load.found").replace("{n}", Array.isArray(data.rows) ? data.rows.length : (data.rows ?? 0))));
        const errors = data.errors ?? [];
        if (errors.length) { // row error list: row, field, code; nothing can be confirmed while errors remain
          const err = make("div", undefined, "tour-errors"); err.dataset.testid = "tour-errors"; err.append(make("h3", `${t("tour.load.errors")} (${errors.length})`));
          const ul = make("ul"); for (const x of errors) ul.append(make("li", [t("tour.load.row") + " " + x.row, x.field, tr("tour.error." + x.code, x.code)].filter(Boolean).join(" · "))); err.append(ul); box.append(err);
        }
        const confirm = button(t("tour.load.confirm"), "tour-confirm", "primary"); confirm.disabled = errors.length > 0;
        confirm.addEventListener("click", async () => { try { await api("/api/tours/import/" + encodeURIComponent(data.importId) + "/confirm", { method: "POST", body: {} }); result.replaceChildren(make("p", t("tour.load.done"), "crm-note")); file.value = ""; go.disabled = true; loadHistory(); } catch (e) { say(e); } });
        box.append(confirm); result.append(box);
      } catch (e) { message(errorText(e)); }
    });
    loadHistory();
  }

  for (const [id, label] of [["list", t("tour.tab.list")], ["form", t("tour.tab.form")], ["excel", t("tour.tab.excel")]]) {
    const b = make("button", label); b.type = "button"; b.setAttribute("role", "tab"); b.dataset.testid = "tour-tab-" + id; buttons.set(id, b);
    b.addEventListener("click", () => { if (id !== "form") editing = null; show(id); }); tabs.append(b);
  }
  show("list");
}

// #1207 C: the filter panel of the Turlar search tab. The tour search endpoint (#1189) names no offer fields yet, so the controls are shown muted and never filter anything.
export function tourFilterPanel() {
  // #1210 CI fix: the muted filter controls send nothing, so they are a labelled group, not a second <form> in the Tours tab (one form per search panel)
  const box = make("div", undefined, "tour-filters pkg-form inv-muted"); box.dataset.testid = "tour-filters"; box.setAttribute("role", "group"); box.setAttribute("aria-label", t("hs.f.open"));
  const select = (testid, label) => { const sel = make("select"); sel.dataset.testid = testid; sel.disabled = true; sel.append(make("option", t("trf.filter.all"))); return field(label, sel); };
  const price = input("maxPrice", "number", "tour-filter-price"); price.disabled = true;
  box.append(select("tour-filter-duration", t("tour.filter.duration")), select("tour-filter-language", t("tour.filter.language")), field(t("trf.filter.maxPrice"), price),
    select("tour-filter-region", t("tour.filter.region")), select("tour-filter-cancel", t("trf.col.cancellation")));
  const note = make("p", t("tour.filter.soon"), "crm-note"); note.dataset.testid = "tour-filter-soon"; box.append(note);
  return box;
}
