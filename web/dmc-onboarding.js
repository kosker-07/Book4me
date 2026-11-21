import { t } from "./i18n.js";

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

export async function dmcOnboardingDetail({ id, api, el, node, card, view, btn, go }) {
  const content = node("div");
  view().append(content);
  const path = onboardingPath + "/" + encodeURIComponent(id);
  try {
    const [dmc, contracts] = await Promise.all([api(path), api(path + "/contracts")]);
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
  } catch (failure) {
    const error = el("p", { role: "alert" });
    showError(error, "dmc.loadError", failure);
    content.append(error);
  }
}
