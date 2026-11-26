import { validateRatePlanTerms } from "./validation";
import { t, docLangOf } from "./documents-i18n";

// S1-072: the cancellation/payment sentence is a fixed text and follows the document language.
export function ratePlanTermsText(cancellationPolicy: unknown, paymentTerms: unknown, lang?: string): string {
  const l = docLangOf(lang);
  if (!validateRatePlanTerms(cancellationPolicy, paymentTerms)) return t(l, "termsUndefined");
  const c = cancellationPolicy as { freeUntilDays: number; penaltyType: string; penaltyValue: number; noShowPenaltyType: string; noShowPenaltyValue: number };
  const p = paymentTerms as { dueDaysBeforeCheckIn: number };
  const penalty = (type: string, value: number) => type === "nights"
    ? t(l, "penaltyNights", { n: String(value) })
    : t(l, "penaltyPercent", { pct: String(value) });
  return t(l, "termsSentence", {
    days: String(c.freeUntilDays),
    penalty: penalty(c.penaltyType, c.penaltyValue),
    noShowPenalty: penalty(c.noShowPenaltyType, c.noShowPenaltyValue),
    payDays: String(p.dueDaysBeforeCheckIn),
  });
}
