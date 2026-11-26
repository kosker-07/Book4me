// UI-OTP-1 (#891, spec S1.12): the login second step and Account -> Security. API: feature/otp-1-email (/api/auth/2fa/email/*, /api/auth/2fa/method)
// and the TOTP routes (/api/auth/2fa/verify, /recover, /challenge). Methods: app code or e-mail code. No QR enrolment here (not merged): an account without an
// app code set up gets the e-mail code. A 6-box code input (paste, numeric keyboard, one-time-code), resend with a countdown, clear error states, recovery code link.
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("otp.error." + (e?.code || e?.message), t("otp.error.generic"));
export const maskEmail = (email) => { const [local = "", domain = ""] = String(email).split("@"); return (local[0] ?? "") + "•••@" + domain; };
const post = (api, path, body, method = "POST") => api(path, { method, body });

// six boxes: type, paste, backspace; onComplete fires when all six digits are there
export function codeBoxes({ label, onComplete }) {
  const wrap = make("div", undefined, "otp-boxes"); wrap.setAttribute("role", "group"); wrap.setAttribute("aria-label", label);
  const boxes = [];
  for (let i = 0; i < 6; i++) {
    const b = make("input"); b.type = "text"; b.inputMode = "numeric"; b.maxLength = 1; b.pattern = "[0-9]"; b.dataset.testid = "otp-box-" + i;
    b.setAttribute("aria-label", t("otp.digit").replace("{n}", i + 1));
    if (i === 0) b.autocomplete = "one-time-code";
    boxes.push(b); wrap.append(b);
  }
  const value = () => boxes.map((b) => b.value).join("");
  const done = () => { if (value().length === 6) onComplete?.(value()); };
  const fill = (digits, from = 0) => { digits.split("").slice(0, 6 - from).forEach((d, k) => { boxes[from + k].value = d; }); boxes[Math.min(5, from + digits.length)].focus(); done(); };
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(-1); if (b.value && i < 5) boxes[i + 1].focus(); done(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ""; } if (e.key === "ArrowLeft" && i > 0) boxes[i - 1].focus(); if (e.key === "ArrowRight" && i < 5) boxes[i + 1].focus(); });
    b.addEventListener("paste", (e) => { const d = (e.clipboardData?.getData("text") ?? "").replace(/\D/g, ""); if (!d) return; e.preventDefault(); fill(d, 0); });
  });
  return { el: wrap, value, clear: () => { boxes.forEach((b) => { b.value = ""; }); boxes[0].focus(); }, focus: () => boxes[0].focus() };
}

// ---- login second step ----
// Resolves with the final login response ({ token, user ... }); rejects with code CANCELLED when the user goes back, INVALID_2FA_CHALLENGE when it expired.
export function runSecondStep({ api, host, email, challenge, methods = ["totp", "email"], secondFactor, enrolRequired }) {
  return new Promise((resolve, reject) => {
    const appAvailable = !enrolRequired && methods.includes("totp");
    let method = secondFactor === "email" || !appAvailable ? "email" : "totp";
    let timer = null;
    const panel = make("section", undefined, "otp-step"); panel.dataset.testid = "otp-step"; host.append(panel);
    const finish = (data) => { clearInterval(timer); panel.remove(); resolve(data); };
    const cancel = (code = "CANCELLED") => { clearInterval(timer); panel.remove(); reject(Object.assign(new Error(code), { code })); };

    function render({ recovery = false, notice = "" } = {}) {
      clearInterval(timer);
      panel.replaceChildren(make("h2", t("otp.title")));
      const err = make("p", "", "otp-error"); err.setAttribute("role", "alert"); err.dataset.testid = "otp-error";
      const info = make("p", "", "crm-note"); info.dataset.testid = "otp-info";
      const noticeEl = make("p", notice, "crm-note"); noticeEl.dataset.testid = "otp-notice"; noticeEl.hidden = !notice;
      const fail = async (e) => {
        if (e?.code === "INVALID_2FA_CHALLENGE") { cancel("INVALID_2FA_CHALLENGE"); return; }
        err.textContent = errorText(e);
      };
      if (recovery) {
        panel.append(make("p", t("otp.recoveryLead"), "crm-note"));
        const input = make("input"); input.type = "text"; input.autocomplete = "off"; input.dataset.testid = "otp-recovery-input"; input.setAttribute("aria-label", t("otp.recoveryLabel"));
        const go = make("button", t("otp.verify"), "primary"); go.type = "button"; go.dataset.testid = "otp-recovery-go";
        go.addEventListener("click", async () => { err.textContent = ""; try { finish(await post(api, "/api/auth/2fa/recover", { challenge, recoveryCode: input.value.trim() })); } catch (e) { fail(e); } });
        const back = make("button", t("otp.backToCode"), "ghost sm"); back.type = "button"; back.addEventListener("click", () => render());
        panel.append(input, go, err, back);
        return;
      }
      const lead = method === "email" ? t("otp.emailLead").replace("{to}", maskEmail(email)) : t("otp.appLead");
      panel.append(make("p", lead, "otp-lead"), noticeEl, info);
      const boxes = codeBoxes({ label: t(method === "email" ? "otp.emailLabel" : "otp.appLabel"), onComplete: () => verify() });
      panel.append(boxes.el, err);
      const verifyBtn = make("button", t("otp.verify"), "primary"); verifyBtn.type = "button"; verifyBtn.dataset.testid = "otp-verify";
      let busy = false;
      async function verify() {
        if (busy || boxes.value().length !== 6) return; busy = true; verifyBtn.disabled = true; err.textContent = "";
        try {
          const path = method === "email" ? "/api/auth/2fa/email/verify" : "/api/auth/2fa/verify";
          finish(await post(api, path, { challenge, code: boxes.value() }));
        } catch (e) { await fail(e); boxes.clear(); } finally { busy = false; verifyBtn.disabled = false; }
      }
      verifyBtn.addEventListener("click", verify);
      panel.append(verifyBtn);
      if (method === "email") {
        const resend = make("button", "", "ghost sm"); resend.type = "button"; resend.dataset.testid = "otp-resend";
        let left = 0;
        const draw = () => { resend.disabled = left > 0; resend.textContent = left > 0 ? t("otp.resendIn").replace("{n}", left) : t("otp.resend"); };
        const startCountdown = (s = 60) => { left = s; draw(); clearInterval(timer); timer = setInterval(() => { left -= 1; draw(); if (left <= 0) clearInterval(timer); }, 1000); };
        const send = async () => {
          err.textContent = "";
          try { await post(api, "/api/auth/2fa/email/send", { challenge }); info.textContent = t("otp.sent"); startCountdown(); }
          catch (e) { if (e?.code === "OTP_RESEND_TOO_SOON") { info.textContent = t("otp.sent"); startCountdown(); } else { await fail(e); startCountdown(e?.code === "OTP_HOURLY_LIMIT" ? 3600 : 0); draw(); } }
        };
        resend.addEventListener("click", send);
        panel.append(resend);
        send();
      }
      const links = make("div", undefined, "otp-links");
      if (method === "email" && appAvailable) { const b = make("button", t("otp.useApp"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-use-app"; b.addEventListener("click", () => { method = "totp"; render(); }); links.append(b); }
      if (method === "totp") { const b = make("button", t("otp.useEmail"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-use-email"; b.addEventListener("click", () => { method = "email"; render(); }); links.append(b); }
      if (appAvailable) { const b = make("button", t("otp.useRecovery"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-use-recovery"; b.addEventListener("click", () => render({ recovery: true })); links.append(b); }
      const back = make("button", t("otp.backToPassword"), "ghost sm"); back.type = "button"; back.dataset.testid = "otp-back"; back.addEventListener("click", () => cancel());
      links.append(back); panel.append(links);
      boxes.focus();
    }
    render(enrolRequired ? { notice: t("otp.noApp") } : {});
  });
}

// ---- Account -> Security: choose the method after confirming the current second factor ----
export function securityCard({ api, message }) {
  const card = make("section", undefined, "card otp-security"); card.dataset.testid = "otp-security";
  card.append(make("h2", t("otp.security")), make("p", t("otp.securityLead"), "crm-note"));
  const body = make("div"); card.append(body);
  const start = make("button", t("otp.change"), "primary"); start.type = "button"; start.dataset.testid = "otp-change"; body.append(start);
  start.addEventListener("click", async () => {
    message("");
    let ch, current, appOk;
    try {
      const first = await post(api, "/api/auth/2fa/challenge", {});
      const second = await post(api, "/api/auth/2fa/email/challenge", { challenge: first.challenge });
      ch = second.challenge; current = second.secondFactor ?? "email"; appOk = !first.enrolRequired;
    } catch (e) { body.replaceChildren(make("p", t("otp.notConnected"), "crm-note")); return; }
    body.replaceChildren();
    body.append(make("p", t("otp.current").replace("{m}", t("otp.method." + current)), "otp-current"));
    const pick = make("select"); pick.dataset.testid = "otp-method";
    for (const m of ["totp", "email"]) { if (m === "totp" && !appOk) continue; const o = make("option", t("otp.method." + m)); o.value = m; pick.append(o); }
    pick.value = current === "email" ? (appOk ? "totp" : "email") : "email";
    const lbl = make("label"); lbl.append(make("span", t("otp.newMethod")), pick);
    const err = make("p", "", "otp-error"); err.setAttribute("role", "alert"); err.dataset.testid = "otp-error";
    // the current second factor is confirmed first (an e-mail code is sent when that is the current one)
    const confirmLead = make("p", t(current === "email" ? "otp.confirmEmail" : "otp.confirmApp"), "crm-note");
    const boxes = codeBoxes({ label: t("otp.confirmLabel"), onComplete: () => save() });
    const send = make("button", t("otp.sendCode"), "ghost sm"); send.type = "button"; send.dataset.testid = "otp-send-code";
    const saveBtn = make("button", t("otp.confirmSwitch"), "primary"); saveBtn.type = "button"; saveBtn.dataset.testid = "otp-confirm";
    async function sendCode() { err.textContent = ""; try { await post(api, "/api/auth/2fa/email/send", { challenge: ch }); err.textContent = ""; confirmLead.textContent = t("otp.sent"); } catch (e) { err.textContent = errorText(e); } }
    async function save() {
      if (boxes.value().length !== 6) return; err.textContent = "";
      try { const r = await post(api, "/api/auth/2fa/method", { challenge: ch, method: pick.value, code: boxes.value() }, "PUT"); body.replaceChildren(make("p", t("otp.switched").replace("{m}", t("otp.method." + r.secondFactor)), "crm-note")); if (Array.isArray(r.recoveryCodes) && r.recoveryCodes.length) showCodes(r.recoveryCodes); }
      catch (e) { err.textContent = errorText(e); boxes.clear(); }
    }
    send.addEventListener("click", sendCode); saveBtn.addEventListener("click", save);
    body.append(lbl, confirmLead, ...(current === "email" ? [send] : []), boxes.el, err, saveBtn);
    if (current === "email") sendCode();
  });
  // recovery codes are shown once, when the server returns them
  function showCodes(codes) {
    const box = make("div", undefined, "otp-codes"); box.dataset.testid = "otp-recovery-codes";
    box.append(make("h3", t("otp.recoveryTitle")), make("p", t("otp.recoveryOnce"), "crm-note"));
    const ul = make("ul"); for (const c of codes) ul.append(make("li", c, "otp-code")); box.append(ul); body.append(box);
  }
  return card;
}
