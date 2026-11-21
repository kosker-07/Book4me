import { t } from "./i18n.js";
import { api } from "./service.js";

const dialog = document.getElementById("twoFactor");
const template = document.getElementById("twoFactorTemplate");
const post = (action, body) => api("/api/auth/2fa/" + action, { method: "POST", body });

function drawQr(canvas, uri, qrcode) {
  const qr = qrcode(0, "M");
  qr.addData(uri);
  qr.make();
  const modules = qr.getModuleCount();
  const scale = 5;
  const quietZone = 4;
  canvas.width = canvas.height = (modules + quietZone * 2) * scale;
  const context = canvas.getContext("2d");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "#000";
  for (let row = 0; row < modules; row++) {
    for (let col = 0; col < modules; col++) {
      if (qr.isDark(row, col))
        context.fillRect((col + quietZone) * scale, (row + quietZone) * scale, scale, scale);
    }
  }
}

const errorKeys = {
  INVALID_2FA_CODE: "invalidCode",
  INVALID_RECOVERY_CODE: "invalidRecovery",
  INVALID_2FA_CHALLENGE: "expired",
  TOO_MANY_2FA_ATTEMPTS: "locked",
  "2FA_ALREADY_ENABLED": "enabled",
};

export async function openTwoFactor({ loginChallenge, onClose, onVerified }) {
  if (dialog.open) return;
  dialog.replaceChildren(template.content.cloneNode(true));
  const part = name => dialog.querySelector("[data-" + name + "]");
  const text = (name, key = name) => { part(name).textContent = t("totp." + key); };
  const form = dialog.querySelector("form");
  const input = form.elements.code;
  const cancel = part("cancel");
  const verify = part("verify");
  const switchMode = part("switch");
  const enrol = part("enrol");
  const qr = part("qr");
  const recovery = part("recovery");
  let pending = true;
  let recovering = false;
  dialog.querySelector("h2").textContent = t("totp.title");
  qr.setAttribute("aria-label", t("totp.qr"));
  for (const name of ["scan", "manual", "verify", "saved", "copy", "download", "cancel"]) text(name);
  text("recovery-help", "recoveryHelp");

  const close = () => {
    dialog.close();
    dialog.replaceChildren();
    dialog.oncancel = null;
    onClose?.();
  };
  cancel.onclick = close;
  dialog.oncancel = event => {
    event.preventDefault();
    if (!pending && recovery.hidden) close();
  };
  cancel.disabled = true;
  text("status", "loading");
  dialog.showModal();

  let challenge, enrolRequired;
  try {
    ({ challenge, enrolRequired } = loginChallenge || await post("challenge"));
    if (!loginChallenge && !enrolRequired) {
      text("status", "enabled");
      return;
    }
    if (enrolRequired) {
      const { default: qrcode } = await import("./vendor/qrcode-generator.js");
      const { secret, otpauthUri } = await post("enrol", { challenge });
      drawQr(qr, otpauthUri, qrcode);
      part("secret").textContent = secret;
      enrol.hidden = false;
    }
  } catch (error) {
    part("status").textContent = "";
    text("error", errorKeys[error.code] || "failed");
    return;
  } finally {
    pending = false;
    cancel.disabled = false;
  }

  function showCodeInput() {
    part("error").textContent = "";
    input.value = "";
    input.inputMode = recovering ? "text" : "numeric";
    input.pattern = recovering ? ".*\\S.*" : "[0-9]{6}";
    input.maxLength = recovering ? 128 : 6;
    input.autocomplete = recovering ? "off" : "one-time-code";
    input.spellcheck = false;
    text("code-label", recovering ? "recoveryCode" : "code");
    text("switch", recovering ? "useAuthenticator" : "useRecovery");
    input.focus();
  }
  part("status").textContent = "";
  form.hidden = false;
  switchMode.hidden = enrolRequired;
  switchMode.onclick = () => {
    recovering = !recovering;
    showCodeInput();
  };
  showCodeInput();

  form.onsubmit = async event => {
    event.preventDefault();
    if (pending) return;
    pending = input.disabled = verify.disabled = switchMode.disabled = cancel.disabled = true;
    part("error").textContent = "";
    let result;
    try {
      result = recovering
        ? await post("recover", { challenge, recoveryCode: input.value.trim() })
        : await post("verify", { challenge, code: input.value });
    } catch (error) {
      input.value = "";
      text("error", error.status === 429 ? "locked" : errorKeys[error.code] || "failed");
      const restart = error.status === 429 || error.code === "INVALID_2FA_CHALLENGE";
      pending = cancel.disabled = false;
      input.disabled = verify.disabled = switchMode.disabled = restart;
      (restart ? cancel : input).focus();
      return;
    }
    pending = false;
    input.value = "";
    enrol.remove();
    form.remove();
    const finish = async () => {
      close();
      await onVerified?.();
    };
    const codes = result.recoveryCodes;
    if (!codes?.length) {
      await finish();
      return;
    }
    cancel.hidden = true;
    recovery.hidden = false;
    for (const code of codes) {
      const item = document.createElement("li");
      const value = document.createElement("code");
      value.textContent = code;
      item.append(value);
      part("codes").append(item);
    }
    const error = part("error");
    part("copy").onclick = async () => {
      error.textContent = "";
      try {
        await navigator.clipboard.writeText(codes.join("\n") + "\n");
      } catch {
        error.textContent = t("totp.copyFailed");
      }
    };
    part("download").onclick = () => {
      const file = new Blob([codes.join("\n") + "\n"], { type: "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = "recovery-codes.txt";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    part("saved").onclick = finish;
    part("saved").focus();
  };
}
