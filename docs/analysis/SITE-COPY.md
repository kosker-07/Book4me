# SITE-COPY — landing page content brief (TR + EN)

Analysis only, no code. Base `867d71c`, 25 Nov 2026. Deliverable for #726 part A (site task #725).

Rules I applied, from `corporate-site/AI_FIRST_COMMERCIAL_CLAIMS_AUDIT.md` "Publication restrictions"
(lines 30-38): keep preview/planned qualifiers, do not advertise unrestricted cross-DMC visibility, AI is a
paid operator-managed router with a quota and an approval queue (no free models, no BYOK, no autonomous
financial writes), no live GDS/ticketing/instant-booking promises, no split payments or stored cards, no
named partners, no invented numbers. Hotelbeds is not named anywhere below: it is test-only and
`system_admin`-only (`web/app.js:2009-2010`), so it is not a sellable coverage claim.

Every line is either true at base or carries a qualifier. The "evidence / qualifier" column says which.

## 1. Hero

| Element | TR | EN | Evidence / qualifier |
| --- | --- | --- | --- |
| Headline | B2B seyahat operasyonunuzu tek panelde yönetin | Run your B2B travel operation from one panel | True: one panel serves operator, DMC, sub-agency and back office (`server/permissions.ts:7`) |
| Support line | Otel rezervasyonu, sözleşme yönetimi, finans ve onay akışları — rol bazlı yetkilerle, aynı yerde. | Hotel booking, contract management, finance and approvals — role-based, in one place. | True. Do not add "tüm tedarikçiler" / "all suppliers": live supplier coverage is not sellable today |
| CTA 1 (primary) | Panele giriş yap | Sign in to the panel | Links to the real login (`/app/`, HTTP 200 on staging). It is a login, not a free trial — there is no self-signup route at base |
| CTA 2 (secondary) | Sunumu isteyin | Request a demo | Contact anchor on the same page; no calendar integration exists, so this must be a mailto or form, not a booking widget |

Hero quick-search: **do not ship one.** A public search box cannot return prices: `/api/agency/searches`
requires an authenticated session (`server/app.ts:411`). A decorative search box that always asks for login
is worse than no box — it is exactly the "poor interface" complaint. Keep the hero to the two CTAs.

## 2. Four value cards

| Card | TR | EN | Evidence / qualifier |
| --- | --- | --- | --- |
| Roller ve yetkiler | Rol bazlı yetki, modül bazlı görünürlük | Role-based access, module-level visibility | True and fail-closed: `server/permissions.ts:43` `TOGGLE_GATED`, `:58` `toggleEnabled`. Say "modül açıp kapatma", not "her şeyi özelleştirme" |
| Rezervasyon akışı | Tek kazanan teklif, tedarikçi onayıyla kesinleşen rezervasyon | One winning offer, confirmed only after supplier approval | Matches spec §2.2/§11. Do not say "anında onay" / "instant confirmation" |
| Finans ve belgeler | Cari, komisyon ve belge takibi | Ledger, commission and document handling | True: finance ledger (`050_finance_ledger.sql`), proforma/voucher documents (`server/documents-i18n.ts`). Do not promise "e-fatura entegrasyonu" — not built |
| AI Center | AI ajanları, bütçe sınırı ve onay kuyruğu ile | AI agents with a budget cap and an approval queue | True as a capability, but preview-qualified: several agents are not dispatchable yet. Card must carry "önizleme" / "preview" |

## 3. Services (list block)

| Service | TR | EN | Qualifier |
| --- | --- | --- | --- |
| Hotel search and booking | Otel arama ve rezervasyon | Hotel search and booking | Live for the internal inventory; supplier coverage is not advertised |
| Contracts and rates | Sözleşme, fiyat ve müsaitlik yönetimi | Contracts, rates and availability | True for DMC contracts; no revenue-management claims |
| Sub-agency network | Alt acente yönetimi ve paylaşımı | Sub-agency management and sharing | True; keep "kendi ağınız içinde" / "within your own network" — cross-DMC visibility must not be implied |
| Finance | Cari hesap, komisyon, tahsilat takibi | Ledger, commission and collection tracking | "Takip" (tracking) only; no payment-provider claim |
| Documents | Proforma, voucher ve sözleşme belgeleri | Proforma, voucher and contract documents | True; AR/RU document output is not production-ready, so do not list languages here |
| AI assistance | Yönetim ve operasyon için AI destekli öneriler | AI-assisted suggestions for management and operations | Preview qualifier required; approval queue is mandatory language |

## 4. How it works (3 steps)

| Step | TR | EN |
| --- | --- | --- |
| 1 | Hesabınızı ve rollerinizi tanımlayın | Define your account and roles |
| 2 | Modülleri ve yetkileri açın | Enable the modules and permissions you need |
| 3 | Arayın, onaylayın, belgeleyin | Search, approve, document |

Add one line under the block: "Kurulum ve yetkilendirme ekibimizle birlikte yapılır." /
"Onboarding and permissions are set up with our team." This is true (no self-service provisioning exists)
and it protects against the "where is the signup" question.

## 5. ATLAS block

| Element | TR | EN |
| --- | --- | --- |
| Title | ATLAS — yönetim asistanı | ATLAS — your management assistant |
| Body | ATLAS, operasyon veriniz üzerinden sorularınızı yanıtlar; maliyet ve rezervasyon değişiklikleri onay kuyruğundan geçer. | ATLAS answers questions about your operation; financial and booking changes go through the approval queue. |
| Qualifier | Önizleme: yetenekler rol ve modül açılışına göre kademeli açılır. | Preview: capabilities roll out with your role and enabled modules. |

Do not claim autonomous action. The gate is real and owner-only (`server/ai/approvals.ts:14-19`), and the
budget cap is platform-wide today (`server/ai/budget.ts:8` `ALERT_LEVELS = [70, 90, 100]`), not per DMC —
so no per-tenant quota promise on the site.

## 6. Contact

| Element | TR | EN |
| --- | --- | --- |
| Heading | Konuşalım | Let's talk |
| Body | İhtiyacınızı yazın, ekibimiz kurulum ve kapsam için dönüş yapsın. | Tell us what you need and our team will follow up on setup and scope. |
| Fields | Ad, e-posta, şirket, mesaj | Name, email, company, message |
| Note | Form bir talep oluşturur; otomatik hesap açılmaz. | The form creates a request; no account is created automatically. |

No phone number, address, or company registration detail unless the owner supplies it — inventing contact
data is the one error that cannot be walked back after publication.

## 7. AR and RU second pass

Do not translate the copy above yet. Two blockers come first:

1. The UI dictionaries are key-complete tr/en/ar/ru (218 keys each) but many ar/ru values are still English
   text (see `docs/analysis/I18N_parity_22nov.md`). Marketing copy translated while the product UI is not
   would advertise a language the panel does not deliver.
2. Arabic needs an RTL decision before a landing page ships it: the panel draws its own RTL layout, and the
   landing page must mirror the same way, including the hero and card grid.

Suggested order: TR + EN now; AR + RU after the product-side language pass lands.

## 8. Owner questions

1. Is there a self-service signup planned? Every CTA above assumes "login only"; a signup route changes the
   primary call to action.
2. Company legal name, address and phone for the contact block — I will not invent them.
3. Does the site already exist as a deployable page (`corporate-site/index.html`) that should be rewritten,
   or is this copy for a new page? The brief assumes the existing page is the target.
