// UI-OTP-1 minimum for the staging trial of mandatory 2FA (#891, spec S1.12). Routes: the base server/totp-routes.ts only (/api/auth/2fa/enrol, /verify, /recover).
// With TOTP_ENFORCE=true the login returns { twoFactorRequired, enrolRequired, challenge } and no token: this screen collects the app code (or a recovery code),
// and, when enrolRequired, enrols the authenticator first (QR + secret, then a confirming code) and shows the recovery codes once.
// The e-mail code method is the stacked PR (needs #928). With enforcement off the login never reaches this file.
import { t } from "./i18n.js";

const make = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = String(text); if (cls) n.className = cls; return n; };
const tr = (key, fallback) => { const v = t(key); return v === key ? fallback : v; };
const errorText = (e) => tr("otp.error." + (e?.code || e?.message), t("otp.error.generic"));
const post = (api, path, body) => api(path, { method: "POST", body });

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
export function runSecondStep({ api, host, challenge, enrolRequired }) {
  return new Promise((resolve, reject) => {
    const panel = make("section", undefined, "otp-step"); panel.dataset.testid = "otp-step"; host.append(panel);
    const finish = (data) => { panel.remove(); resolve(data); };
    const cancel = (code = "CANCELLED") => { panel.remove(); reject(Object.assign(new Error(code), { code })); };
    const failWith = (err) => (e) => { if (e?.code === "INVALID_2FA_CHALLENGE") cancel("INVALID_2FA_CHALLENGE"); else err.textContent = errorText(e); };
    const errorLine = () => { const p = make("p", "", "otp-error"); p.setAttribute("role", "alert"); p.dataset.testid = "otp-error"; return p; };
    const backButton = () => { const b = make("button", t("otp.backToPassword"), "ghost sm"); b.type = "button"; b.dataset.testid = "otp-back"; b.addEventListener("click", () => cancel()); return b; };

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

    function showCodeStep() {
      panel.replaceChildren(make("h2", t("otp.title")));
      const form = codeForm(t("otp.appLead"), t("otp.appLabel"), async (code) => finish(await post(api, "/api/auth/2fa/verify", { challenge, code })));
      const recovery = make("button", t("otp.useRecovery"), "ghost sm"); recovery.type = "button"; recovery.dataset.testid = "otp-use-recovery"; recovery.addEventListener("click", showRecovery);
      const links = make("div", undefined, "otp-links"); links.append(recovery, backButton());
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
      panel.append(canvas, secret, ...form.nodes, backButton()); form.focus();
    }
    // the recovery codes are shown once, then the user continues into the app
    function showRecoveryCodes(data) {
      panel.replaceChildren(make("h2", t("otp.recoveryTitle")), make("p", t("otp.recoveryOnce"), "crm-note"));
      const ul = make("ul", undefined, "otp-codes-list"); ul.dataset.testid = "otp-recovery-codes";
      for (const c of data.recoveryCodes) ul.append(make("li", c, "otp-code"));
      const go = make("button", t("otp.continue"), "primary"); go.type = "button"; go.dataset.testid = "otp-continue"; go.addEventListener("click", () => finish(data));
      panel.append(ul, go);
    }
    if (enrolRequired) showEnrolment(); else showCodeStep();
  });
}
