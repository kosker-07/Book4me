import { dictionaries, getLanguage, languageLabels, t } from "./i18n.js";

export const currentDmcContractPath = "/api/dmc/contracts/current";

const onboardingPath = "/api/operator/dmcs";

function showError(element, key, error) {
  element.textContent = [t(key), error.code].filter(Boolean).join(" ");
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
  view().append(content);
  const path = onboardingPath + "/" + encodeURIComponent(id);
  try {
    const [dmc, contracts, signatures] = await Promise.all([
      api(path), api(path + "/contracts"), api(path + "/signatures"),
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
      status.append(row);
    });

    content.append(card(dmc.name, el("div", {}, [
      node("p", dmc.address),
      node("p", dmc.admin_email),
      node("h3", t("dmc.status")),
      status,
      btn(t("dmc.open"), () => go("dmcs")),
    ])));
    const refresh = () => go("dmc-detail", "replaceState", id);
    const ui = { el, node, card, field };
    content.append(
      operatorContracts(ui, { path, api, contracts, signatures, refresh }),
      signatureList(ui, signatures),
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

function submitAction(form, submit, error, action, refresh, canSubmit = () => true) {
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
      showError(error, "dmc.contract.saveError", failure);
      if (fields.length) error.append(" " + fields.join(", "));
    } finally {
      pending = false;
      submit.disabled = !canSubmit();
    }
  });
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

export async function dmcCurrentContract({ api, el, node, card, view, go }) {
  const ui = { el, node, card };
  const content = node("div");
  view().append(content);
  try {
    const { contract, signatures, languages } = await api(currentDmcContractPath);
    if (!contract) {
      content.append(card(t("dmc.contract"), node("p", contractLabel("empty"))));
      return;
    }

    const terms = el("div", {}, [contractTerms(ui, contract)]);
    const review = el("div", {}, [terms]);
    const { bed4book, dmc } = signatures;
    if (!bed4book) {
      review.append(node("p", contractLabel("waiting")));
    } else if (!dmc) {
      const language = el("select", { name: "language", required: true }, languages.map((value) =>
        el("option", { value, text: languageLabels[value] || value })));
      if (languages.includes(getLanguage())) language.value = getLanguage();
      const accept = el("input", { type: "checkbox", required: true });
      const acceptanceText = node("span");
      const acceptance = el("label", {}, [accept, " ", acceptanceText]);
      const submit = el("button", { cls: "primary", type: "submit", disabled: true, text: contractLabel("sign") });
      const error = el("p", { role: "alert" });
      const form = el("form", { cls: "grid" }, [
        el("label", {}, [node("span", contractLabel("language")), language]),
        acceptance,
        el("div", {}, [submit, error]),
      ]);
      function renderSigningLanguage() {
        const code = language.value;
        const label = (key) => dictionaries[code]?.["dmc.contract." + key] ?? contractLabel(key);
        for (const element of [terms, acceptance]) {
          element.lang = code;
          element.dir = code === "ar" ? "rtl" : "ltr";
        }
        terms.replaceChildren(contractTerms(ui, contract, label));
        acceptanceText.textContent = label("accept");
      }
      language.addEventListener("change", renderSigningLanguage);
      renderSigningLanguage();
      submitAction(form, submit, error, (data) => api("/api/dmc/contracts/" + contract.version + "/sign", {
        method: "POST", body: { accept: true, language: data.get("language") },
      }), () => go("dmc-contract", "replaceState"), () => accept.checked);
      review.append(form);
    }
    content.append(card(versionLabel(contract.version), review), signatureList(ui, [bed4book, dmc].filter(Boolean)));
  } catch (failure) {
    const error = el("p", { role: "alert" });
    showError(error, "dmc.loadError", failure);
    content.append(error);
  }
}
