// UI-OTP-1 minimum for the staging trial of mandatory 2FA (#891, spec S1.12). Routes: the base server/totp-routes.ts only (/api/auth/2fa/enrol, /verify, /recover).
// With TOTP_ENFORCE=true the login returns { twoFactorRequired, enrolRequired, challenge } and no token: this screen collects the app code (or a recovery code),
// and, when enrolRequired, enrols the authenticator first (QR + secret, then a confirming code) and shows the recovery codes once.
// Lead/owner 26 Nov: the owner logs in with a code the system SENDS (e-mail, server task #928: /api/auth/2fa/email/send|verify, login returns methods + secondFactor);
// the authenticator app is the second method. The e-mail path is used when the login says so (methods contains "email"); a server without #928 gets the app path as before.
// With enforcement off the login never reaches this file.
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("otp.error." + (e?.code || e?.message), t("otp.error.generic"));
const post = (api, path, body) => api(path, { method: "POST", body });
export const maskEmail = (email) => { const [local = "", domain = ""] = String(email).split("@"); return (local[0] ?? "") + "•••@" + domain; };

// six boxes: type, paste a whole code, backspace/arrows; onComplete fires with all six digits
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
  const fill = (digits) => { digits.split("").slice(0, 6).forEach((d, k) => { boxes[k].value = d; }); boxes[Math.min(5, digits.length)].focus(); done(); };
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => { b.value = b.value.replace(/\D/g, "").slice(-1); if (b.value && i < 5) boxes[i + 1].focus(); done(); });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && i > 0) { boxes[i - 1].focus(); boxes[i - 1].value = ""; } if (e.key === "ArrowLeft" && i > 0) boxes[i - 1].focus(); if (e.key === "ArrowRight" && i < 5) boxes[i + 1].focus(); });
    b.addEventListener("paste", (e) => { const d = (e.clipboardData?.getData("text") ?? "").replace(/\D/g, ""); if (!d) return; e.preventDefault(); fill(d); });
  });
  return { el: wrap, value, clear: () => { boxes.forEach((b) => { b.value = ""; }); boxes[0].focus(); }, focus: () => boxes[0].focus() };
}

function drawQr(canvas, uri, qrcode) {
  const qr = qrcode(0, "M"); qr.addData(uri); qr.make();
  const modules = qr.getModuleCount(), scale = 5, quiet = 4;
  canvas.width = canvas.height = (modules + quiet * 2) * scale;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = "#000";
  for (let r = 0; r < modules; r++) for (let c = 0; c < modules; c++) if (qr.isDark(r, c)) ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
}

// Resolves with the final login response; rejects with code CANCELLED (back to the password) or INVALID_2FA_CHALLENGE (the challenge expired).
export function runSecondStep({ api, host, email, challenge, enrolRequired, methods, secondFactor, backKey = "otp.backToPassword" }) {
  return new Promise((resolve, reject) => {
    const emailAvailable = Array.isArray(methods) && methods.includes("email");
    const appAvailable = !enrolRequired;
    let timer = null;
    const panel = make("section", undefined, "otp-step"); panel.dataset.testid = "otp-step"; host.append(panel);
    const finish = (data) => { clearInterval(timer); panel.remove(); resolve(data); };
    const cancel = (code = "CANCELLED") => { clearInterval(timer); panel.remove(); reject(Object.assign(new Error(code), { code })); };
    const failWith = (err) => (e) => { if (e?.code === "INVALID_2FA_CHALLENGE") cancel("INVALID_2FA_CHALLENGE"); else err.textContent = errorText(e); };
    const errorLine = () => { const p = make("p", "", "otp-error"); p.setAttribute("role", "alert"); p.dataset.testid = "otp-error"; return p; };
    const backButton = () => { const b = make("button", t(backKey), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-back"; b.addEventListener("click", () => cancel()); return b; };

    // the six-digit code, used by the plain step and by the enrolment confirmation
    function codeForm(lead, label, onSubmit) {
      const err = errorLine(); const fail = failWith(err);
      const boxes = codeBoxes({ label, onComplete: () => submit() });
      const go = make("button", t("otp.verify"), "primary"); go.type = "button"; go.dataset.testid = "otp-verify";
      let busy = false;
      async function submit() {
        if (busy || boxes.value().length !== 6) return; busy = true; go.disabled = true; err.textContent = "";
        try { await onSubmit(boxes.value()); } catch (e) { fail(e); boxes.clear(); } finally { busy = false; go.disabled = false; }
      }
      go.addEventListener("click", submit);
      return { nodes: [make("p", lead, "otp-lead"), boxes.el, err, go], focus: () => boxes.focus() };
    }

    // the e-mail code: sent on entry, masked address, resend with a countdown (server window 60 s, 5 per hour)
    function showEmailStep() {
      clearInterval(timer);
      panel.replaceChildren(make("h2", t("otp.title")));
      const info = make("p", "", "crm-note"); info.dataset.testid = "otp-info";
      const err = errorLine(); const fail = failWith(err);
      const resend = make("button", "", "ghost sm"); resend.type = "button"; resend.dataset.testid = "otp-resend";
      let left = 0;
      const draw = () => { resend.disabled = left > 0; resend.textContent = left > 0 ? t("otp.resendIn").replace("{n}", left) : t("otp.resend"); };
      const countdown = (s) => { left = s; draw(); clearInterval(timer); if (s > 0) timer = setInterval(() => { left -= 1; draw(); if (left <= 0) clearInterval(timer); }, 1000); };
      const send = async () => {
        err.textContent = "";
        try { await post(api, "/api/auth/2fa/email/send", { challenge }); info.textContent = t("otp.sent"); countdown(60); }
        catch (e) { if (e?.code === "OTP_RESEND_TOO_SOON") { info.textContent = t("otp.sent"); countdown(60); } else { fail(e); countdown(e?.code === "OTP_HOURLY_LIMIT" ? 3600 : 0); } }
      };
      resend.addEventListener("click", send);
      const form = codeForm(t("otp.emailLead").replace("{to}", maskEmail(email)), t("otp.emailLabel"), async (code) => finish(await post(api, "/api/auth/2fa/email/verify", { challenge, code })));
      const links = make("div", undefined, "otp-links");
      const link = (testid, key, fn) => { const b = make("button", t(key), "ghost sm"); b.type = "button"; b.dataset.testid = testid; b.addEventListener("click", fn); links.append(b); };
      if (appAvailable) { link("otp-use-app", "otp.useApp", showCodeStep); link("otp-use-recovery", "otp.useRecovery", showRecovery); }
      else link("otp-setup-app", "otp.setupApp", showEnrolment);
      links.append(backButton());
      panel.append(form.nodes[0], info, ...form.nodes.slice(1), resend, links); form.focus(); draw(); send();
    }
    function showCodeStep() {
      clearInterval(timer);
      panel.replaceChildren(make("h2", t("otp.title")));
      const form = codeForm(t("otp.appLead"), t("otp.appLabel"), async (code) => finish(await post(api, "/api/auth/2fa/verify", { challenge, code })));
      const recovery = make("button", t("otp.useRecovery"), "ghost sm"); recovery.type = "button"; recovery.dataset.testid = "otp-use-recovery"; recovery.addEventListener("click", showRecovery);
      const links = make("div", undefined, "otp-links"); links.append(recovery);
      if (emailAvailable) { const b = make("button", t("otp.useEmail"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-use-email"; b.addEventListener("click", showEmailStep); links.append(b); }
      links.append(backButton());
      panel.append(...form.nodes, links); form.focus();
    }
    function showRecovery() {
      panel.replaceChildren(make("h2", t("otp.title")), make("p", t("otp.recoveryLead"), "crm-note"));
      const err = errorLine(); const fail = failWith(err);
      const input = make("input"); input.type = "text"; input.autocomplete = "off"; input.dataset.testid = "otp-recovery-input"; input.setAttribute("aria-label", t("otp.recoveryLabel"));
      const go = make("button", t("otp.verify"), "primary"); go.type = "button"; go.dataset.testid = "otp-recovery-go";
      go.addEventListener("click", async () => { err.textContent = ""; try { finish(await post(api, "/api/auth/2fa/recover", { challenge, recoveryCode: input.value.trim() })); } catch (e) { fail(e); } });
      const back = make("button", t("otp.backToCode"), "ghost sm"); back.type = "button"; back.addEventListener("click", showCodeStep);
      panel.append(input, go, err, back); input.focus();
    }
    async function showEnrolment() {
      panel.replaceChildren(make("h2", t("otp.enrolTitle")), make("p", t("otp.enrolLead"), "crm-note"));
      let enrol;
      try { enrol = await post(api, "/api/auth/2fa/enrol", { challenge }); }
      catch (e) { if (e?.code === "INVALID_2FA_CHALLENGE") { cancel("INVALID_2FA_CHALLENGE"); return; } if (e?.code === "2FA_ALREADY_ENABLED") { showCodeStep(); return; } const p = errorLine(); p.textContent = errorText(e); panel.append(p, backButton()); return; }
      const canvas = make("canvas", undefined, "otp-qr"); canvas.dataset.testid = "otp-qr"; canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", t("otp.enrolQrAlt"));
      const secret = make("p", undefined, "otp-secret"); secret.append(make("span", t("otp.enrolSecret") + ": "), make("code", String(enrol.secret).replace(/(.{4})/g, "$1 ").trim())); secret.dataset.testid = "otp-secret";
      try { const { default: qrcode } = await import("./vendor/qrcode-generator.js"); drawQr(canvas, enrol.otpauthUri, qrcode); } catch { canvas.hidden = true; }
      const form = codeForm(t("otp.enrolConfirm"), t("otp.appLabel"), async (code) => {
        const data = await post(api, "/api/auth/2fa/verify", { challenge, code });
        if (Array.isArray(data.recoveryCodes) && data.recoveryCodes.length) showRecoveryCodes(data); else finish(data);
      });
      const tail = make("div", undefined, "otp-links");
      if (emailAvailable) { const b = make("button", t("otp.useEmailInstead"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-use-email"; b.addEventListener("click", showEmailStep); tail.append(b); }
      tail.append(backButton());
      panel.append(canvas, secret, ...form.nodes, tail); form.focus();
    }
    // the recovery codes are shown once, then the user continues into the app
    function showRecoveryCodes(data) {
      panel.replaceChildren(make("h2", t("otp.recoveryTitle")), make("p", t("otp.recoveryOnce"), "crm-note"));
      const ul = make("ul", undefined, "otp-codes-list"); ul.dataset.testid = "otp-recovery-codes";
      for (const c of data.recoveryCodes) ul.append(make("li", c, "otp-code"));
      const go = make("button", t("otp.continue"), "primary"); go.type = "button"; go.dataset.testid = "otp-continue"; go.addEventListener("click", () => finish(data));
      panel.append(ul, go);
    }
    // the e-mail code comes first when the server offers it (owner's choice); then the app code; a first-time account without an e-mail path enrols the app
    if (emailAvailable && (secondFactor === "email" || enrolRequired || !appAvailable)) showEmailStep();
    else if (enrolRequired) showEnrolment();
    else showCodeStep();
  });
}

// Account -> Security (#891, S1.12 / S1-122): with enforcement off an operator or DMC account switches the authenticator app on itself.
// Base routes only: POST /api/auth/2fa/challenge (signed in; system_admin, back_office, master_agency) -> { challenge, enrolRequired },
// then the same enrolment as the login (enrol -> QR + key -> verify -> recovery codes once). There is no status, reset or switch-off route:
// an account that already has it is told so, and a reset goes through the administrator.
export function securityCard({ api, email }) {
  const card = make("section", undefined, "card otp-security"); card.dataset.testid = "otp-security";
  card.append(make("h2", t("otp.security")), make("p", t("otp.securityLead"), "crm-note"));
  const body = make("div"); card.append(body);
  // a failure stays on screen inline until the next try (ui-ux-pro-max "Persistent Error Messages"); results are a polite status
  const note = (key) => { const p = make("p", t(key), "crm-note"); p.dataset.testid = "otp-security-note"; p.setAttribute("role", /error|Expired/.test(key) ? "alert" : "status"); return p; };
  const idle = (noteKey) => {
    const start = make("button", t("otp.setUp"), "primary"); start.type = "button"; start.dataset.testid = "otp-setup";
    start.addEventListener("click", async () => {
      start.disabled = true;
      let first;
      try { first = await post(api, "/api/auth/2fa/challenge", {}); }
      catch (e) { body.replaceChildren(note(e?.status === 404 || e?.status === 405 ? "otp.notConnected" : "otp.error.generic")); if (!(e?.status === 404 || e?.status === 405)) body.append(start); start.disabled = false; return; }
      // a security state is only claimed from a well-formed answer: a challenge string and an explicit enrolRequired (#1592 review 1)
      const wellFormed = typeof first?.challenge === "string" && first.challenge !== "" && typeof first?.enrolRequired === "boolean";
      if (!wellFormed) { idle("otp.error.generic"); return; }
      if (first.enrolRequired === false) { body.replaceChildren(note("otp.isOn")); return; }
      body.replaceChildren();
      try { await runSecondStep({ api, host: body, email, challenge: first.challenge, enrolRequired: true, backKey: "otp.cancelSetup" }); body.replaceChildren(note("otp.nowOn")); }
      catch (e) { idle(e?.code === "INVALID_2FA_CHALLENGE" ? "otp.setupExpired" : undefined); } // plain Cancel stays silent; an expired set-up says so (review 2)
    });
    body.replaceChildren(...(noteKey ? [note(noteKey)] : []), start);
  };
  idle();
  return card;
}
