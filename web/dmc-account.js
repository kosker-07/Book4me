// UI-ONB-1 (#896): the DMC's "Complete your account" screen, below the contract (web/dmc-contract-sign.js): where the account stands (three gates,
// in words) and the four documents the operator reviews one by one. While the panel is closed nothing else is reachable (S1-040 / S1-044).
// The API takes a file reference (text), not a binary; the DMC cannot read per-document decisions (GET .../documents is operator-only), so a sent
// document shows "sent, waiting" for this visit and the screen says that a rejected document is sent again. Gaps are listed on #753.
import { t } from "./i18n.js";

const TYPES = ["signed_contract", "company_info", "tax_certificate", "bank_info"];
const make = (tag, text, cls) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = String(text);
  if (cls) node.className = cls;
  return node;
};
const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ""));

export async function renderDmcDocuments({ view, api, agencyId }) {
  const section = make("section", undefined, "card dmca");
  section.dataset.testid = "dmc-account";
  view.append(section);
  if (!agencyId) return;
  const path = "/api/operator/dmcs/" + encodeURIComponent(agencyId);
  section.append(make("h2", t("dmcAcct.title")));
  const stands = make("div", undefined, "dmca-stands");
  const docs = make("div", undefined, "dmca-docs");
  section.append(stands, make("h3", t("dmcAcct.docsTitle")), make("p", t("dmcAcct.docsIntro"), "dmca-muted"), docs);

  const slot = (type) => {
    const box = make("fieldset", undefined, "dmca-slot");
    box.dataset.testid = "dmc-doc-" + type;
    box.append(make("legend", t("dmc.document." + type)));
    const label = make("label");
    label.append(make("span", t("dmcAcct.fileRef") + " (" + t("dmcAcct.required") + ")"));
    const input = make("input");
    input.type = "text";
    input.name = "fileRef";
    input.maxLength = 500;
    input.required = true;
    label.append(input);
    const status = make("p", undefined, "dmca-status");
    status.setAttribute("role", "status");
    const error = make("p", undefined, "dmca-error");
    error.setAttribute("role", "alert");
    const send = make("button", t("dmcAcct.send"), "primary sm");
    send.type = "button";
    send.disabled = true;
    input.addEventListener("input", () => { send.disabled = !input.value.trim(); });
    send.addEventListener("click", async () => {
      if (send.disabled) return;
      send.disabled = true;
      error.textContent = "";
      try {
        await api(path + "/documents", { method: "POST", body: { type, fileRef: input.value.trim() } });
        status.textContent = t("dmcAcct.sent");
        send.textContent = t("dmcAcct.sendAgain");
        input.value = "";
      } catch (failure) {
        error.textContent = t("dmcAcct.sendError");
        send.disabled = !input.value.trim();
      }
    });
    box.append(label, send, status, error);
    return box;
  };
  for (const type of TYPES) docs.append(slot(type));
  docs.after(make("p", t("dmcAcct.rejectedNote"), "dmca-muted"));

  async function loadStands() {
    stands.replaceChildren(make("p", t("dmcAcct.loading"), "dmca-muted"));
    try {
      const dmc = await api(path);
      const both = dmc.contract_signed_bed4book && dmc.contract_signed_dmc;
      const list = make("ul", undefined, "dmca-gates");
      list.dataset.testid = "dmc-gates";
      for (const [key, done, text] of [
        ["contract", both, t(both ? "dmcAcct.contractDone" : "dmcAcct.contractWaiting")],
        ["documents", Number(dmc.documents_approved) === 4, fill(t("dmcAcct.docsApproved"), { n: Number(dmc.documents_approved) || 0 })],
        ["approval", dmc.admin_approved, t(dmc.admin_approved ? "dmcAcct.approvalDone" : "dmcAcct.approvalWaiting")],
      ]) {
        const li = make("li", undefined, done ? "is-done" : "is-waiting");
        li.dataset.testid = "dmc-gate-" + key;
        li.append(make("span", done ? "✓" : "○", "dmca-mark"), make("span", text));
        li.setAttribute("aria-label", text + " — " + t(done ? "dmc.done" : "dmc.pending"));
        list.append(li);
      }
      stands.replaceChildren(list, make("p", t("dmcAcct.opensNote"), "dmca-muted"));
    } catch (failure) {
      const fail = make("div", undefined, "dmca-error");
      fail.setAttribute("role", "alert");
      fail.append(make("span", t("dmcAcct.loadError") + " "));
      const again = make("button", t("dmcAcct.retry"), "ghost sm");
      again.type = "button";
      again.addEventListener("click", loadStands);
      fail.append(again);
      stands.replaceChildren(fail);
    }
  }
  await loadStands();
}
