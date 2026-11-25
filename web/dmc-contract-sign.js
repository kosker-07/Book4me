import { getLanguage, languageLabels, supportedLanguages, t } from "./i18n.js";

const currentContract = "/api/dmc/contracts/current";

export async function renderDmcContractSign({ view, api, el, fail }) {
  const screen = el("section", { cls: "card", testid: "dmc-contract-sign" });
  screen.style.cssText = "max-inline-size: 52rem; overflow-wrap: anywhere;";
  view.append(screen);

  let language = getLanguage();
  const text = (key) => t("dmcContract." + key, language);
  const heading = () => el("h1", { text: text("title") });
  const button = (key, onClick, cls = "ghost") =>
    el("button", { type: "button", text: text(key), onClick, cls });

  function signatureSlot(side, signature) {
    const slot = el("section", { testid: "contract-signature-" + side }, [
      el("h2", { text: side === "dmc" ? "DMC" : "BED4BOOK" }),
    ]);
    if (!signature) {
      slot.append(el("p", { text: text("pending") }));
      return slot;
    }
    const time = el("time", {
      dateTime: signature.signedAt,
      text: new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(new Date(signature.signedAt)),
    });
    slot.append(el("p", {}, [el("bdi", { text: signature.signerUserId }), " · ", time]));
    return slot;
  }

  function render({ contract, signatures, languages }) {
    const choices = languages.filter((code) => supportedLanguages.includes(code));
    if (!choices.includes(language)) language = choices[0] ?? getLanguage();
    screen.lang = language;
    screen.dir = language === "ar" ? "rtl" : "ltr";
    screen.replaceChildren(heading());
    if (!contract) {
      screen.append(el("p", { text: text("empty") }));
      return;
    }

    const select = el("select", {
      style: "max-inline-size: 16rem;",
      onChange: () => {
        language = select.value;
        render({ contract, signatures, languages });
        screen.querySelector("select").focus();
      },
    }, choices.map((code) => el("option", { value: code, text: languageLabels[code], lang: code })));
    select.value = language;
    const terms = el("dl");
    const dateFormat = new Intl.DateTimeFormat(language, { dateStyle: "medium", timeZone: "UTC" });
    const listFormat = new Intl.ListFormat(language);
    const list = (items) => listFormat.formatToParts(items).map(({ type, value }) =>
      type === "element" ? el("bdi", { text: value }) : value);
    for (const [key, value] of [
      ["version", contract.version],
      ["starts", dateFormat.format(new Date(contract.startsOn))],
      ["ends", dateFormat.format(new Date(contract.endsOn))],
      ["services", list(contract.services)],
      ["currencies", list(contract.currencies)],
      ["payment", contract.paymentTerms],
      ["extra", contract.extraTerms],
    ]) {
      if (Array.isArray(value) && !value.length || !value) continue;
      const description = el("dd", {
        dir: Array.isArray(value) ? screen.dir : "auto",
        style: "margin-inline-start: 0; margin-block-end: .75rem; white-space: pre-wrap;",
      });
      description.append(...(Array.isArray(value) ? value : [String(value)]));
      terms.append(el("dt", { text: text(key), style: "font-weight: 600;" }), description);
    }
    screen.append(
      el("label", {}, [el("span", { text: text("language") }), select]),
      terms,
      signatureSlot("bed4book", signatures.bed4book),
      signatureSlot("dmc", signatures.dmc),
    );
    if (signatures.dmc || !signatures.bed4book || !choices.length) return;

    const error = el("p", { hidden: true });
    error.setAttribute("role", "alert");
    const accept = el("input", {
      type: "checkbox",
      style: "inline-size: 1.4rem; block-size: 1.4rem; min-block-size: 0; margin: 0;",
      onChange: () => { sign.disabled = !accept.checked; },
    });
    const sign = button("sign", async () => {
      if (!accept.checked || sign.disabled) return;
      sign.disabled = accept.disabled = select.disabled = true;
      error.hidden = true;
      try {
        const dmc = await api("/api/dmc/contracts/" + contract.version + "/sign", {
          method: "POST",
          body: { accept: true, language },
        });
        render({ contract, signatures: { ...signatures, dmc }, languages });
      } catch (failure) {
        if (failure.status === 401 && screen.isConnected) return fail(failure);
        if (failure.code === "ALREADY_SIGNED" || failure.status === 404) return load();
        error.textContent = text("signError");
        error.hidden = false;
        accept.disabled = select.disabled = false;
        sign.disabled = !accept.checked;
      }
    }, "primary");
    sign.disabled = true;
    screen.append(el("label", {
      style: "display: flex; align-items: center; gap: .625rem; min-block-size: 2.75rem; cursor: pointer;",
    }, [accept, el("span", { text: text("accept") })]), sign, error);
  }

  async function load() {
    const loading = el("p", { text: text("loading") });
    loading.setAttribute("role", "status");
    screen.replaceChildren(heading(), loading);
    try {
      render(await api(currentContract));
    } catch (failure) {
      if (failure.status === 401 && screen.isConnected) return fail(failure);
      if (failure.status === 404) {
        render({ contract: null, languages: supportedLanguages });
        return;
      }
      screen.replaceChildren(heading(), el("p", { text: text("loadError") }), button("retry", load));
    }
  }

  await load();
}
