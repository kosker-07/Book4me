# PILOT-ATLAS-2 — ATLAS onay, izolasyon, gelistirme talebi ve maliyet senaryolari (S189-S198)

Docs only. Task #1089. Branch `docs/pilot-atlas-propose`, base `claude/clever-thompson-awnwcc` @ `a39becf4`.
Adds one file to `docs/pilot/` (the directory does not exist at base; this branch creates it).

Kapsam: ATLAS **okuma + oneri** modunda (V1). Dort yuzey:

| Yuzey | Spec | Kod PR | Head | Durum |
|---|---|---|---|---|
| Aksiyon onayi (kuyruk, onay/red) | S1-206, S1-207 | **#485** | `eaa9a11d` | CONFLICTING |
| Kapsam ve kiraci izolasyonu | S1-170, S1-171, S1-176 | **#522** | `a2e02308` | CONFLICTING |
| Gelistirme talep kutusu | S1-177 | **#537** | `0e00f477` | MERGEABLE |
| AI maliyeti (yalniz operator) | S1-216, S1-217 | **#459** | `d4c23190` | MERGEABLE |

`#485` ve `#522` ayni `116_ai_conversations.sql` dosyasini ve `M122`/`M123` mutasyonlarini ekliyor;
`#522` ayrica `ma1-approval-guard` testini de tasiyor. Bu bir numara sahipligi konusudur, worker
karari degil: once hangi PR'in `116`yu tuttugu netlesmeli, sonra digeri yeniden numaralanmali.

**Base'de ATLAS onay/izolasyon/talep kodu yok.** Base'de yalniz `server/ai/owner-routes.ts`
(`POST /api/ai/assistant/ask`) ve `server/ai/cost.ts` var. Bu yuzden S189-S193 bugun
BLOCKED-NOT-MERGED, S194-S198 ise "PR indikten sonra READY" durumundadir.

Bu belgedeki `server/ai/*` ve `tests/server/ai*` yollari **yalniz yukaridaki PR dallarinda**
varbulunur; base'de yoktur. Bir yolu base uzerinde ararken bulunamazsa bu bir hata degil, PR sirasidir.

Bicim #1062/#971 ile ayni: `ID | amac | on kosul | adimlar | beklenen | spec | durum`.

## Nasil calistirilir

1. PR dallarindan bir ortam: `npm run db:migrate` (116 / 125 gelir), server up.
2. Iki kiraci kur: DMC A ve DMC B (her biri kendi sub-agency'si ile); bir operator
   (`system_admin`), bir `back_office`.
3. Onay senaryolari icin `approval_queue` satiri gerekir; bir "para cikisi" aksiyonu oneri olarak
   tetiklendiginde satir olusur. Kuyruk okumasi `GET /api/ai/approvals` (yalniz `tenant_id IS NULL`
   satirlari).
4. Maliyet senaryolari icin `ai_runs` icine bir iki tamamlanmis kosu gerekir; sifir tokenli kosu
   maliyet satiri yazmaz.
5. **UI yok.** #723 AI Center ekrani bu dort yuzeyi gostermiyor; tum adimlar API + SQL duzeyinde.

## Senaryolar

| ID | amac | on kosul | adimlar | beklenen | spec | durum |
|---|---|---|---|---|---|---|
| S189 | Para/lansman aksiyonu oneri olarak kuyruga girer, calismaz | `system_admin` oturumu, bir para cikisi aksiyonu | `POST /api/ai/assistant/ask` ile aksiyonu tetikle; `approval_queue` ve ilgili tabloyu oku | Aksiyon uygulanmaz; `approval_queue` icinde bir `pending` satir olusur; arac riski `low` degil | S1-206a/b | BLOCKED-NOT-MERGED (#485) |
| S190 | Onay/red yetkisi operator ve onun yetkilendirdigi back office | Kuyrukta bir satir | `POST /api/ai/approvals/:id/approve` (operator), ikinci satirda `/reject`; sonra DMC oturumuyla ayni cagri | Operator 200; para cikisi onayi yalniz sahibinde; DMC 404/403; karar `ai_audit`e aktor ile yazilir | S1-206, S1-207b | BLOCKED-NOT-MERGED (#485) |
| S191 | Sohbet ve e-posta ayni konusma kaydini paylasir | Bir kullanici, iki kanal | Sohbette bir tur, e-posta tetikleyicisiyle bir tur; `ai_conversations` ve `ai_audit` oku | Tek konusma kimligi; iki audit satirinda `actor`, `channel`, `agent` dolu | S1-207a/b | BLOCKED-NOT-MERGED (#485) |
| S192 | Baska kullanicinin ve baska DMC'nin konusmasi 404 | Iki kullanici, iki DMC | Konusmayi oku, listele, devam ettir; her seferinde diger oturumla dene | Her uc cagride 404; operator de kiraci konusmasina yandan giremez | S1-176a/b/c | BLOCKED-NOT-MERGED (#522) |
| S193 | Asistan kapsami kullanicininkinden genis olamaz | Modulu kapali bir kullanici; baska kiraciya ait bir kayit | Ekran onerisi iste; kapsam disi kaydi sor; yazma deneyen bir arac oner | Kullanici kapsamindaki modul onerilir, disindaki onerilmez; yabanci kayit `NOT_FOUND`; yazma araci kapsamda yok | S1-170a/b, S1-171a/b | BLOCKED-NOT-MERGED (#522) |
| S194 | Gelistirme talebi acilir, aksiyon calismaz | Bir DMC kullanicisi | `POST /api/ai/dev-requests` `{what, why, module}`; eksik alanla tekrar dene | 201 + talep satiri; hicbir is uygulanmaz; eksik alan 400 `INVALID_INPUT` | S1-177a/f | READY (API, #537) |
| S195 | Talep kiraci izolasyonlu, karari operator verir | DMC A talebi; DMC B ve talep sahibi oturumlari | DMC B ile `GET /api/ai/dev-requests/:id`; DMC B ile karar; operator `reject` gerekcesiz, sonra gerekceli | DMC B 404; DMC ve talep sahibi karar veremez (404); gerekcesiz red 400; gerekceli red 200 + bildirim | S1-177b/c/d | READY (API, #537) |
| S196 | Talep raporu yalniz operator | Bir kac talep, iki farkli modul | `GET /api/ai/dev-requests/report` (operator, sonra DMC) | Operator modul/siklik/talep eden kirilimi alir; DMC 404 | S1-177e | READY (API, #537) |
| S197 | AI maliyeti yalniz operatorun defterinde | Bir DMC kirasinda tamamlanmis AI kosusu | `GET /api/ai/costs` (operator, sonra DMC); DMC defterini ve ekstresini oku | Operator kalem + toplam gorur; DMC maliyet/fiyat/marj gormez; DMC defterinde `ai_cost` satiri yok | S1-216c, S1-217a/b/c | READY (API, #459) |
| S198 | Bilinmeyen model ve sifir token | Iki kosu: bilinmeyen model kimligi, ve token'siz kosu | Kosulari tamamla; `GET /api/ai/costs` oku | Bilinmeyen model saglayici varsayilan fiyatiyla maliyetlenir; sifir tokenli kosu icin satir yazilmaz | S1-216b | READY (API, #459) |

## Ozet

| Karar | Sayi | Senaryolar |
|---|---|---|
| READY (PR indikten sonra API duzeyinde) | 5 | S194-S198 |
| BLOCKED-NOT-MERGED | 5 | S189-S193 (#485, #522) |
| BLOCKED-NO-UI | 0 ayri satir | Ekran dogrulamasi #723 ile birlikte tamamen yok; her senaryo API/SQL duzeyinde kosar |

## Testciye notlar

- **Onay kuyrugu platform duzeyidir.** `GET /api/ai/approvals` yalniz `tenant_id IS NULL` satirlarini
  dondurur (`center-routes.ts:64-70`), yani kiraci ici onay gorunmez. Kiraci bazli onay bekleniyorsa
  bu bir kapsam karari, senaryo hatasi degil.
- **Maliyet ucu kiraci kimligi gecirmez.** `GET /api/ai/costs` `listAiCosts(pool, {tenantId: null,
  ...})` cagirir (`center-routes.ts:93-97`); DMC'ye kapali olmasi `listAiCosts` icindeki
  `OPERATOR_ONLY` kontrolunden gelir (`server/ai/cost.ts`), ucun kendi kontrolunden degil.
- **Talep karari 404 dondurur, 403 degil.** Yetkisiz karar denemesinde `missing(res)` cagrilir
  (`center-routes.ts:216-218`), yani "yetkin yok" bilgisi sizdirilmaz.
- **Gorunen adlar 4'suz.** ATLAS, yalniz ic kimlikte `4atlas`; ekranda ve metinde onek yok.
  Ayrinti: `docs/analysis/NAMES-NO4.md` (PR #816).
- **Soru metinleri** icin `docs/analysis/ATLAS-QA-SET.md` (PR #844) kullanilabilir; sorular
  TR/EN/AR/RU.

## EN summary

Ten scenarios S189-S198 cover ATLAS in read+propose mode. Five need PR #485 or #522 merged first
(approval queue, decision rights, one conversation record per channel, cross-tenant 404, scope
narrowing); both PRs are CONFLICTING today and both add `116_ai_conversations.sql` plus `M122`/`M123`,
so they need one migration owner before either merges. Five are ready once #537 and #459 merge
(development request box: create, tenant isolation, operator-only decision, report; AI cost:
operator-only ledger, unknown model priced at provider default, zero-token run writes nothing).
No UI exists for any of it (#723), so every step is API-level or SQL-level.

## Kanit haritasi

| Iddia | Kaynak (PR head) |
|---|---|
| aksiyon oneri olarak kuyruga girer, calismaz | `tests/server/ma1-approval-guard.integration.test.ts` S1-206b (#485) |
| her para/lansman aksiyonu `low` disi risk | ayni dosya S1-206a |
| tek konusma kaydi, aktor/kanal/ajan audit | ayni dosya S1-207a/b; `server/ai/conversations.ts:16` `recordConversationTurn` |
| baska kullanici/DMC 404, operator yan kapi yok | `tests/server/ai5-assistant-isolation.integration.test.ts` S1-176a/b/c (#522) |
| kapsam kullanicidan genis olamaz, yabanci kayit yok | `tests/server/ai1-assistant-scope.integration.test.ts` S1-170a/b, S1-171a/b; `server/ai/assistant-scope.ts:12` `narrowScope`, `:45` `filterToolsForUser` |
| talep acma/izolasyon/karar/rapor | `tests/server/ai6-dev-request-box.integration.test.ts` S1-177a-f (#537); `server/ai/dev-requests.ts:52/62/69/80/100`; uclar `server/ai/center-routes.ts:198-227` |
| karari yalniz operator verir (404) | `server/ai/dev-requests.ts:83`, `:101`; `center-routes.ts:216-217` |
| maliyet yalniz operator defterinde | `tests/server/ai-cost-ledger.integration.test.ts` S1-216b/c, S1-217a/b/c (#459); `center-routes.ts:93` |
| onay kuyrugu platform duzeyi | `server/ai/center-routes.ts:64-70` (#537/#459), `:74` onay/red ucu |
