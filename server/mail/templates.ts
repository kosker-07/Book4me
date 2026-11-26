// E-mail templates. They accept only whitelisted, customer-safe fields. Net price, margin, platform fee and
// DMC / supplier identity must never reach an e-mail; keys that look like them are rejected outright.
import type { Rendered } from "./outbox";

const FORBIDDEN_KEY = /(^|_|\b)(net|margin|markup|fee|platform|supplier|dmc|cost|commission)(_|\b|$)/i;

export function assertSafeTemplateData(data: unknown, path = "data"): void {
  if (data === null || typeof data !== "object") return;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (FORBIDDEN_KEY.test(key.replace(/([a-z])([A-Z])/g, "$1_$2"))) throw new Error(`FORBIDDEN_MAIL_FIELD:${path}.${key}`);
    assertSafeTemplateData(value, `${path}.${key}`);
  }
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const wrap = (title: string, lines: string[], dir?: "rtl") => ({
  html: `<div${dir ? ` dir="${dir}"` : ""} style="font-family:Arial,sans-serif;max-width:560px"><h2>${esc(title)}</h2>${lines.map(l => `<p>${esc(l)}</p>`).join("")}<p style="color:#666">BED4BOOK</p></div>`,
  text: `${title}\n\n${lines.join("\n")}\n\nBED4BOOK`
});

export interface BookingMailData { reference: string; guestName: string; hotelName: string; checkIn: string; checkOut: string; total: string; currency: string }

export function bookingConfirmation(data: BookingMailData): Rendered {
  assertSafeTemplateData(data);
  const lines = [`Dear ${data.guestName},`, `Your booking ${data.reference} at ${data.hotelName} is confirmed.`, `Stay: ${data.checkIn} to ${data.checkOut}.`, `Total: ${data.total} ${data.currency}.`];
  return { subject: `Booking confirmation ${data.reference}`, ...wrap("Booking confirmation", lines) };
}

export function voucherReady(data: { reference: string; guestName: string; hotelName: string }): Rendered {
  assertSafeTemplateData(data);
  return { subject: `Voucher ${data.reference}`, ...wrap("Your voucher is ready", [`Dear ${data.guestName},`, `The voucher for booking ${data.reference} at ${data.hotelName} is ready in your account.`]) };
}

export function paymentReminder(data: { reference: string; amountDue: string; currency: string; dueDate: string; readUrl?: string }): Rendered {
  assertSafeTemplateData(data);
  const base = wrap("Payment reminder", [`Booking ${data.reference} has ${data.amountDue} ${data.currency} due by ${data.dueDate}.`]);
  if (!data.readUrl || !/^https:\/\/[^\s"'<>]+$/.test(data.readUrl)) return { subject: `Payment reminder ${data.reference}`, ...base };
  const link = `<p><a href="${esc(data.readUrl)}">I have read this reminder</a></p>`;
  return { subject: `Payment reminder ${data.reference}`, html: base.html.replace('<p style="color:#666">', link + '<p style="color:#666">'),
           text: base.text.replace("\n\nBED4BOOK", `\n\nI have read this reminder: ${data.readUrl}\n\nBED4BOOK`) };
}

export function contractExpiry(data: { contractNumber: string; endDate: string }): Rendered {
  assertSafeTemplateData(data);
  return { subject: `Contract ${data.contractNumber} ends on ${data.endDate}`, ...wrap("Contract expiry", [`Contract ${data.contractNumber} ends on ${data.endDate}. Please review it before then.`]) };
}

// S1-127: the e-mail OTP is sent in the user's own language (users.language), English when none is set.
interface OtpCopy { subject: string; title: string; intro: (minutes: number) => string; ignore: string }
const OTP_COPY: Record<string, OtpCopy> = {
  en: { subject: "Your BED4BOOK verification code", title: "Verification code",
        intro: m => `Your one-time verification code is ${m} minutes valid:`, ignore: "If you did not try to sign in, change your password." },
  tr: { subject: "BED4BOOK doğrulama kodunuz", title: "Doğrulama kodu",
        intro: m => `Tek kullanımlık doğrulama kodunuz ${m} dakika geçerlidir:`, ignore: "Giriş denemesi size ait değilse parolanızı değiştirin." },
  ar: { subject: "رمز التحقق من BED4BOOK", title: "رمز التحقق",
        intro: m => `رمز التحقق لمرة واحدة صالح لمدة ${m} دقائق:`, ignore: "إذا لم تحاول تسجيل الدخول، فغيّر كلمة المرور." },
  ru: { subject: "Ваш код подтверждения BED4BOOK", title: "Код подтверждения",
        intro: m => `Ваш одноразовый код подтверждения действует ${m} минут:`, ignore: "Если вы не пытались войти, смените пароль." }
};

export function emailOtpCode(data: { code: string; minutes: number; language?: string | null }): Rendered {
  assertSafeTemplateData(data);
  const lang = String(data.language || "en").toLowerCase();
  // Own-property check: a value such as 'constructor' or 'toString' must fall back to English, not throw.
  const copy = Object.prototype.hasOwnProperty.call(OTP_COPY, lang) ? OTP_COPY[lang]! : OTP_COPY.en!;
  return { subject: copy.subject, ...wrap(copy.title, [copy.intro(data.minutes), data.code, copy.ignore], lang === "ar" ? "rtl" : undefined) };
}
