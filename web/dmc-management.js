// UI-ONB-1 (#896): Commercial -> DMC Management. The list of DMCs with their onboarding gates, a decision queue ("waiting"), and the entry to open a new DMC.
// The server has no "list DMCs with their gates" endpoint yet: the list is the agencies list (type master) plus GET /api/operator/dmcs/:id per DMC
// (real data, capped); a DMC without an onboarding record (older DMCs) is counted apart, never shown as waiting. Gate state is always text, not colour alone.
import { t } from "./i18n.js";

const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));
const MAX_DMCS = 60;

// S1-115: every list screen has a Download. A small formula-safe CSV of the rows shown (this branch sits below the shared list filter, so it has its own).
const csvCell = (value) => {
  let text = value === null || value === undefined ? "" : String(value);
  if (!/^[+-]?\d+(\.\d+)?$/.test(text) && /^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\n\r;]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
};
const toCsv = (header, lines) => "\uFEFF" + [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n") + "\r\n";
function saveCsv(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url; link.download = name; document.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function contractState(dmc) {
  if (dmc.contract_signed_bed4book && dmc.contract_signed_dmc) return "both";
  if (dmc.contract_signed_bed4book) return "bed4book";
  if (dmc.contract_signed_dmc) return "dmc";
  return "none";
}

export async function renderDmcManagement({ view, api, go, openForm }) {
  const root = view();
  const page = make("section", undefined, "dmcm");
  page.dataset.testid = "dmc-management";
  root.append(page);

  const bar = make("div", undefined, "dmcm-bar");
  bar.append(make("p", t("dmcm.lead"), "dmcm-lead"));
  const open = make("button", t("dmc.open"), "primary");
  open.type = "button";
  open.dataset.testid = "dmc-open";
  open.setAttribute("aria-expanded", "false");
  bar.append(open);
  const formHost = make("div", undefined, "dmcm-form");
  formHost.hidden = true;
  open.addEventListener("click", async () => {
    const show = formHost.hidden;
    formHost.hidden = !show;
    open.setAttribute("aria-expanded", String(show));
    if (show && !formHost.childElementCount) await openForm(() => formHost);
  });
  const waitingBlock = make("section", undefined, "dmcm-block");
  waitingBlock.dataset.testid = "dmc-waiting";
  const openBlock = make("section", undefined, "dmcm-block");
  openBlock.dataset.testid = "dmc-open-list";
  page.append(bar, formHost, waitingBlock, openBlock);

  const table = (rows) => {
    const tbl = make("table", undefined, "list stacked");
    const head = make("tr");
    for (const key of ["colName", "colAddress", "colContract", "colDocuments", "colApproval", "colState", "colAction"]) head.append(make("th", t("dmcm." + key)));
    const thead = make("thead");
    thead.append(head);
    tbl.append(thead);
    const body = make("tbody");
    for (const { agency, dmc } of rows) {
      const tr = make("tr");
      tr.dataset.testid = "dmc-row";
      const cells = [
        ["colName", agency.name],
        ["colAddress", dmc.address || "—"],
        ["colContract", t("dmcm.contract." + contractState(dmc))],
        ["colDocuments", fill(t("dmcm.docs"), { n: Number(dmc.documents_approved) || 0 })],
        ["colApproval", t(dmc.admin_approved ? "dmcm.approved" : "dmcm.waiting")],
        ["colState", t(dmc.panel_open ? "dmcm.stateOpen" : "dmcm.stateClosed")],
      ];
      for (const [key, value] of cells) { const td = make("td", value); td.dataset.label = t("dmcm." + key); tr.append(td); }
      const action = make("td"); action.dataset.label = t("dmcm.colAction");
      const review = make("button", t(dmc.panel_open ? "dmcm.view" : "dmcm.review"), dmc.panel_open ? "ghost sm" : "primary sm");
      review.type = "button";
      review.dataset.testid = "dmc-review";
      review.setAttribute("aria-label", review.textContent + ": " + agency.name);
      review.addEventListener("click", () => go("dmc-detail", "pushState", agency.id));
      action.append(review);
      tr.append(action);
      body.append(tr);
    }
    tbl.append(body);
    const scroll = make("div", undefined, "scroll");
    scroll.append(tbl);
    return scroll;
  };
  // Download of the rows shown in one list (text as the table shows it: contract, documents, approval, state)
  const download = (rows, name, testid) => {
    const button = make("button", t("dmcm.download"), "ghost sm");
    button.type = "button"; button.dataset.testid = testid;
    button.addEventListener("click", () => saveCsv(name, toCsv(
      ["colName", "colAddress", "colContract", "colDocuments", "colApproval", "colState"].map((key) => t("dmcm." + key)),
      rows.map(({ agency, dmc }) => [agency.name, dmc.address || "", t("dmcm.contract." + contractState(dmc)), Number(dmc.documents_approved) || 0, t(dmc.admin_approved ? "dmcm.approved" : "dmcm.waiting"), t(dmc.panel_open ? "dmcm.stateOpen" : "dmcm.stateClosed")]))));
    return button;
  };

  async function load() {
    for (const block of [waitingBlock, openBlock]) block.replaceChildren(make("p", t("dmcm.loading"), "dmcm-muted"));
    try {
      const { items = [] } = await api("/api/admin/agencies");
      const allDmcs = items.filter((a) => a.type === "master");
      const dmcs = allDmcs.slice(0, MAX_DMCS);
      // never a silently short decision queue: when there are more DMCs than the screen reads, say so
      const cappedNote = allDmcs.length > MAX_DMCS ? make("p", fill(t("dmcm.capped"), { shown: MAX_DMCS, total: allDmcs.length }), "dmcm-muted") : null;
      if (cappedNote) cappedNote.dataset.testid = "dmc-capped";
      const states = await Promise.all(dmcs.map(async (agency) => {
        try { return { agency, dmc: await api("/api/operator/dmcs/" + encodeURIComponent(agency.id)) }; }
        catch (error) { if (error?.status === 404) return { agency, dmc: null }; throw error; }
      }));
      const known = states.filter((s) => s.dmc);
      const waiting = known.filter((s) => !s.dmc.panel_open);
      const live = known.filter((s) => s.dmc.panel_open);
      const noRecord = states.length - known.length;
      waitingBlock.replaceChildren(make("h2", fill(t("dmcm.waitingTitle"), { n: waiting.length })));
      if (cappedNote) waitingBlock.append(cappedNote);
      if (waiting.length) waitingBlock.append(download(waiting, "bed4book-dmcs-waiting.csv", "dmcm-download-waiting"), table(waiting));
      else {
        waitingBlock.append(make("p", t("dmcm.noneWaiting"), "dmcm-muted"));
      }
      openBlock.replaceChildren(make("h2", fill(t("dmcm.openTitle"), { n: live.length })));
      if (live.length) openBlock.append(download(live, "bed4book-dmcs-open.csv", "dmcm-download-open"), table(live));
      else openBlock.append(make("p", t("dmcm.noneOpen"), "dmcm-muted"));
      if (noRecord) openBlock.append(make("p", fill(t("dmcm.noRecord"), { n: noRecord }), "dmcm-muted"));
    } catch (error) {
      const fail = make("div", undefined, "dmcm-error");
      fail.setAttribute("role", "alert");
      fail.append(make("span", t("dmcm.error")));
      const again = make("button", t("dmcm.retry"), "ghost sm");
      again.type = "button";
      again.addEventListener("click", load);
      fail.append(again);
      waitingBlock.replaceChildren(fail);
      openBlock.replaceChildren();
    }
  }
  await load();
}
