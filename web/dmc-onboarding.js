import { getLanguage, languageLabels, t } from "./i18n.js";

const onboardingPath = "/api/operator/dmcs";

function showError(element, key, error) {
  element.textContent = [t(key), error.message || error.code].filter(Boolean).join(" ");
}

export async function openDmcForm({ api, el, node, card, view, field, go }) {
  const content = node("div");
  const error = el("p", { role: "alert" });
  content.append(error);
  view().append(card(t("dmc.open"), content));

  let packages;
  try {
    ({ items: packages } = await api("/api/admin/packages"));
  } catch (failure) {
    showError(error, "dmc.loadError", failure);
    return;
  }
  if (!packages.length) {
    content.append(node("p", t("dmc.noPackages")));
    return;
  }

  const option = (value, text) => el("option", { value, text });
  const packageSelect = el("select", { name: "packageId", required: true }, [
    option("", t("dmc.packageSelect")),
    ...packages.map(({ id, name }) => option(id, name)),
  ]);
  const company = field(t("dmc.company"), "name");
  company.querySelector("input").maxLength = 200;
  const email = field(t("dmc.adminEmail"), "adminEmail", "email");
  email.querySelector("input").maxLength = 254;
  const subdomain = field(t("dmc.subdomain"), "subdomain");
  const subdomainInput = subdomain.querySelector("input");
  subdomainInput.pattern = "[a-z0-9][a-z0-9\\-]{1,61}[a-z0-9]";
  subdomainInput.maxLength = 63;

  const submit = el("button", { cls: "primary", type: "submit", text: t("dmc.open") });
  const form = el("form", { cls: "grid" }, [
    company, email, el("label", {}, [node("span", t("dmc.package")), packageSelect]),
    subdomain, el("div", {}, [submit]),
  ]);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    const data = new FormData(form);
    const body = Object.fromEntries([...data].map(([key, value]) => [key, value.trim()]));
    submit.disabled = true;
    error.textContent = "";
    try {
      const dmc = await api(onboardingPath, { method: "POST", body });
      if (form.isConnected) await go("dmc-detail", "pushState", dmc.id);
    } catch (failure) {
      showError(error, "dmc.createError", failure);
    } finally {
      submit.disabled = false;
    }
  });
  content.append(form);
}

export async function dmcOnboardingDetail({ id, api, el, node, card, view, btn, field, go }) {
  const content = node("div");
  content.className = "dmcd";
  view().append(content);
  const path = onboardingPath + "/" + encodeURIComponent(id);
  try {
    const [dmc, contracts, signatures, documents] = await Promise.all([
      api(path), api(path + "/contracts"), api(path + "/signatures"), api(path + "/documents"),
    ]);
    const steps = [
      ["created", true],
      ["contract", contracts.length > 0],
      ["signatures", dmc.contract_signed_bed4book && dmc.contract_signed_dmc],
      ["documents", Number(dmc.documents_approved) === 4],
      ["approval", dmc.admin_approved],
      ["active", dmc.panel_open],
    ];
    const current = steps.findIndex(([, done]) => !done);
    const status = node("ol");
    status.setAttribute("aria-label", t("dmc.status"));
    steps.forEach(([key, done], index) => {
      const row = node("li");
      if (index === current || (current === -1 && key === "active")) {
        row.setAttribute("aria-current", "step");
        row.append(node("strong", t("dmc." + key)));
      } else {
        row.append(node("span", t("dmc." + key)));
      }
      row.append(" — " + t(done ? "dmc.done" : "dmc.pending"));
      // the state is a mark plus words, never a colour alone (ui-ux-pro-max: "Use icons/text in addition to color")
      const mark = node("span", done ? "✓" : "○");
      mark.className = "dmc-mark";
      mark.setAttribute("aria-hidden", "true");
      row.prepend(mark);
      status.append(row);
    });

    content.append(card(dmc.name, el("div", {}, [
      node("p", dmc.address),
      node("p", dmc.admin_email),
      node("h3", t("dmc.status")),
      status,
      btn(t("nav.dmc-management"), () => go("dmc-management")),
    ])));
    const refresh = () => go("dmc-detail", "replaceState", id);
    const ui = { el, node, card, field };
    content.append(
      operatorContracts(ui, { path, api, contracts, signatures, refresh }),
      signatureList(ui, signatures),
      operatorDocuments(ui, { path, api, documents, dmc, refresh }),
    );
  } catch (failure) {
    const error = el("p", { role: "alert" });
    showError(error, "dmc.loadError", failure);
    content.append(error);
  }
}

const services = ["Hotel", "Transfer", "Flight", "Tour"];
const contractKeys = ["startsOn", "endsOn", "services", "currencies", "paymentTerms", "extraTerms"];
const contractLabel = (key) => t("dmc.contract." + key);
const versionLabel = (version) => contractLabel("version") + " " + version;

function contractTerms({ el, node }, contract, label = contractLabel) {
  return el("dl", {}, contractKeys.flatMap((key) => {
    let value = contract[key];
    if (key === "services") value = value.map(label).join(", ");
    if (key === "currencies") value = value.join(", ");
    return [node("dt", label(key)), el("dd", { dir: "auto", text: value || "—" })];
  }));
}

function signatureList({ el, node, card }, signatures) {
  const list = el("ul", {}, signatures.map((signature) => {
    const date = new Date(signature.signedAt);
    return el("li", {}, [
      node("strong", versionLabel(signature.version) + " · " + contractLabel(signature.side)),
      " · ", node("span", signature.signerUserId),
      " · ", el("time", { dateTime: signature.signedAt, text: date.toLocaleString(getLanguage()) }),
      ...(signature.language ? [" · ", languageLabels[signature.language] || signature.language] : []),
    ]);
  }));
  return card(contractLabel("signatures"), signatures.length ? list : node("p", contractLabel("unsigned")));
}

function submitAction(form, submit, error, action, refresh, canSubmit = () => true, errorKey = "dmc.contract.saveError") {
  let pending = false;
  form.addEventListener("input", () => { submit.disabled = pending || !canSubmit(); });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pending || !canSubmit()) return;
    pending = true;
    submit.disabled = true;
    error.textContent = "";
    try {
      await action(new FormData(form));
      if (form.isConnected) await refresh();
    } catch (failure) {
      const fields = Object.entries(failure.fields || {}).map(([key, code]) => contractLabel(key) + " (" + code + ")");
      showError(error, errorKey, failure);
      if (fields.length) error.append(" " + fields.join(", "));
    } finally {
      pending = false;
      submit.disabled = !canSubmit();
    }
  });
}

const documentTypes = ["signed_contract", "company_info", "tax_certificate", "bank_info"];

function operatorDocuments({ el, node, card, field }, { path, api, documents, dmc, refresh }) {
  const label = (key) => t("dmc.document." + key);
  const documentsPath = path + "/documents";
  const post = (path, body) => api(path, { method: "POST", body });
  const formFor = (key, inputs, action, canSubmit = () => true) => {
    const submit = el("button", { type: "submit", cls: "primary", text: label(key), disabled: !canSubmit() });
    const error = el("p", { role: "alert" });
    const form = el("form", {}, [...inputs, submit, error]);
    submitAction(form, submit, error, action, refresh, canSubmit, "dmc.document.saveError");
    return form;
  };

  const slots = documentTypes.map((type) => {
    const document = documents.find((entry) => entry.type === type);
    const slot = el("fieldset", { style: "min-inline-size: 0; overflow-wrap: anywhere" }, [
      node("legend", label(type)),
      node("p", label(document?.status || "missing")),
    ]);
    if (document?.fileRef) slot.append(el("p", { dir: "auto", text: document.fileRef }));
    if (document?.reason) slot.append(el("p", { dir: "auto", text: document.reason }));

    if (!dmc.panel_open && (!document || document.status === "rejected")) {
      const reference = field(label("fileRef"), "fileRef");
      const input = reference.querySelector("input");
      input.maxLength = 500;
      slot.append(formFor("saveReference", [reference], (data) =>
        post(documentsPath, { type, fileRef: data.get("fileRef").trim() }), () => Boolean(input.value.trim())));
    }
    if (!dmc.panel_open && document?.status === "pending") {
      const decisionPath = documentsPath + "/" + encodeURIComponent(document.id);
      const reason = field(label("reason"), "reason");
      const input = reason.querySelector("input");
      input.maxLength = 1000;
      slot.append(
        formFor("approve", [], () => post(decisionPath + "/approve")),
        formFor("reject", [reason], (data) =>
          post(decisionPath + "/reject", { reason: data.get("reason").trim() }), () => Boolean(input.value.trim())),
      );
    }
    return slot;
  });

  const gatesComplete = dmc.contract_signed_bed4book && dmc.contract_signed_dmc
    && Number(dmc.documents_approved) === documentTypes.length
    && documentTypes.every((type) => documents.some((entry) => entry.type === type && entry.status === "approved"));
  if (!dmc.panel_open) {
    slots.push(formFor("activate", [], () => post(path + "/approve"), () => gatesComplete));
  }
  return card(label("title"), el("div", { cls: "grid" }, slots));
}

function operatorContracts(ui, { path, api, contracts, signatures, refresh }) {
  const { el, node, card, field } = ui;
  const versions = contracts.map((contract, index) => {
    const entry = el("details", { open: index === 0 }, [
      node("summary", versionLabel(contract.version)),
      contractTerms(ui, contract),
    ]);
    const signed = signatures.some((signature) => signature.version === contract.version && signature.side === "bed4book");
    if (index === 0 && !signed) {
      const submit = el("button", { cls: "primary", type: "submit", text: contractLabel("operatorSign") });
      const error = el("p", { role: "alert" });
      const form = el("form", {}, [submit, error]);
      submitAction(form, submit, error,
        () => api(path + "/contracts/" + contract.version + "/sign", { method: "POST" }), refresh);
      entry.append(form);
    }
    return entry;
  });

  const paymentTerms = field(contractLabel("paymentTerms"), "paymentTerms", "textarea");
  const extraTerms = field(contractLabel("extraTerms"), "extraTerms", "textarea");
  for (const [label, maxLength] of [[paymentTerms, 1000], [extraTerms, 4000]]) {
    Object.assign(label.querySelector("textarea"), { required: false, maxLength, rows: 3 });
  }
  const serviceOptions = el("fieldset", {}, [
    node("legend", contractLabel("services")),
    ...services.map((service) => el("label", {}, [
      el("input", { type: "checkbox", name: "services", value: service }),
      " ", contractLabel(service),
    ])),
  ]);
  const submit = el("button", { cls: "primary", type: "submit", text: contractLabel("create") });
  const error = el("p", { role: "alert" });
  const form = el("form", { cls: "grid" }, [
    field(contractLabel("startsOn"), "startsOn", "date"),
    field(contractLabel("endsOn"), "endsOn", "date"),
    serviceOptions,
    field(contractLabel("currencies"), "currencies"),
    paymentTerms, extraTerms, el("div", {}, [submit, error]),
  ]);
  submitAction(form, submit, error, (data) => api(path + "/contracts", {
    method: "POST",
    body: {
      startsOn: data.get("startsOn"),
      endsOn: data.get("endsOn"),
      services: data.getAll("services"),
      currencies: data.get("currencies").toUpperCase().split(/[\s,]+/).filter(Boolean),
      paymentTerms: data.get("paymentTerms").trim() || null,
      extraTerms: data.get("extraTerms").trim() || null,
    },
  }), refresh);

  return card(contractLabel("versions"), el("div", {}, [
    ...(versions.length ? versions : [node("p", contractLabel("empty"))]),
    form,
  ]));
}
