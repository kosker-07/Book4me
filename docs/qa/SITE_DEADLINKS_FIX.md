# Fix sheet — site dead anchors, robots.txt and sitemap.xml (PREVIEW-QA-2)

Task #1341. Source findings: `docs/analysis/PREVIEW_QA_2.md` (PR #1335) rows N2, N5 and defects
D4, D5, D6. This is a fix specification for the site/deploy owner; the SERHAT lane writes no
`web/` or deploy code.

Measured file: `corporate-site/ai-first-solutions.html` on `ui/claude-pc-site-fix`
(the build the preview serves per PREVIEW-QA-2 §7). Line numbers below are that file at that head;
the file is one statement per line, so `:20` is the whole router and `:21` the whole renderer.

## 1. The 15 anchors: the links are not dead, the ids are

PREVIEW-QA-2 row N2 lists 31 anchors with 15 missing targets, and says clicking sets the hash
without moving the page. Re-read of the source changes the diagnosis in one important way:

- The nav and the category cards are generated from `PRODUCTS` as `href="#"+p.id`
  (`:21`, twice: `#nav` and `#categories`), so all 30 generated anchors point at the 15 product ids.
- `activeId()` (`:18`) maps `location.hash` to a product, and `route()` (`:20`) renders that
  product into `#detail-root`, then calls `window.scrollTo({top:0})`.

So a click **does** open the product detail. What is missing is the anchor itself: the rendered
article carries `data-id`, not `id` (`:20`, `'<article class="solution" data-id="'+p.id+'">'`).
Consequences, all in the same root cause:

1. `document.getElementById(hash)` is `null` for every one of the 15 ids — this is what the QA
   script measured, correctly.
2. `scrollY` stays 0 because the router scrolls to top after swapping the view. That is the
   intended behaviour, so "the page does not move" is not the defect.
3. A deep link works only while the script runs. With JS blocked, or in a crawler that does not
   execute scripts, `#hotel-wholesale` resolves to nothing and the reader stays on the overview.
4. `aria-current` is correct (the router sets it), so keyboard/screen-reader navigation is not
   broken today; the anchor semantics are.

**Fix (one line, covers all 15 anchors and both copies of the link list):**

```js
// corporate-site/ai-first-solutions.html:20, inside route()
root.innerHTML='<article class="solution" id="'+p.id+'" data-id="'+p.id+'">'+ ...
```

Keep `data-id` so any existing CSS or script selector keeps working. After the change the hash has
a real target, `#hotel-wholesale` scrolls, and the no-JS reader still lands on the overview (which
is the honest fallback: the detail body lives in JS only).

### 1.1 Per-anchor table

Every row is fixed by the one line above; the table exists so the QA rerun can assert each id.

| # | Anchor | Product (EN / TR) | Category |
| --- | --- | --- | --- |
| 1 | `#hotel-wholesale` | Hotel Wholesale / Otel Toptan Satışı | 0 |
| 2 | `#hotel-contracting` | Hotel Contracting / Otel Kontrat Yönetimi | 0 |
| 3 | `#dmc-management` | DMC Management / DMC Yönetimi | 1 |
| 4 | `#b2b-marketplace` | B2B Marketplace / B2B Pazaryeri | 1 |
| 5 | `#global-distribution` | Global Distribution / Küresel Dağıtım | 1 |
| 6 | `#flight-charter` | Flight & Charter / Uçuş ve Charter | 2 |
| 7 | `#transfer-services` | Transfer Services / Transfer Hizmetleri | 2 |
| 8 | `#tours-activities` | Tours & Activities / Turlar ve Aktiviteler | 2 |
| 9 | `#static-packaging` | Static Packaging / Statik Paketleme | 2 |
| 10 | `#dynamic-packaging` | Dynamic Packaging / Dinamik Paketleme | 2 |
| 11 | `#ai-automation` | AI & Automation / Yapay Zekâ ve Otomasyon | 3 |
| 12 | `#technology-solutions` | Technology Solutions / Teknoloji Çözümleri | 3 |
| 13 | `#bed4book-vision` | BED4BOOK Vision / BED4BOOK Vizyonu | 4 |
| 14 | `#technology-licensing` | Technology Licensing / Teknoloji Lisanslama | 4 |
| 15 | `#strategic-partnerships` | Strategic Partnerships / Stratejik İş Ortaklıkları | 4 |

The last column is the `cat` index from `PRODUCTS` (`:12`); there are five groups, 0..4, and
packaging sits inside group 2. Read the live `CATEGORIES` array (`:13`) before using group names as
user-facing copy: the labels are translated per language and the split may change.

## 2. `robots.txt` and `sitemap.xml`

Both answer `200 text/html` with the landing page body (PREVIEW-QA-2 N5, defect D6). Nothing is
wrong with the two files' content because the files do not exist; the server falls back to
`index.html` for every unknown path.

**2a. Add the two files** next to `corporate-site/index.html`:

```text
# corporate-site/robots.txt
User-agent: *
Allow: /
Disallow: /app/
Sitemap: https://bed4book.com/sitemap.xml
```

```xml
<!-- corporate-site/sitemap.xml -->
<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>https://bed4book.com/</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>
  <url><loc>https://bed4book.com/ai-first-solutions.html</loc><changefreq>weekly</changefreq><priority>0.8</priority></url>
</urlset>
```

Only paths that really exist belong in the sitemap. The product details are hash routes
(`#hotel-wholesale`), and a hash is not a URL for a sitemap, so they stay out until the site grows
real per-product pages.

**2b. Stop the soft 404.** This is the part that actually fails S1-241: `GET /robots.txt`,
`/sitemap.xml` and `/no-such-page-xyz` all return `200` with the landing page. The app host already
answers a real `404` with an `Error` page (PREVIEW-QA-2 L5), so the site host needs the same rule:
serve `index.html` only for `/` and for existing files; otherwise answer `404`. On a static host
that is the "do not rewrite unknown paths to index.html" setting; behind a proxy, a
`try_files $uri $uri/ =404;` equivalent.

Order matters: ship 2a first. If 2b lands alone, `/robots.txt` returns a correct `404` and the
crawler sees no robots file at all.

## 3. Same class, one extra row: the login "Forgot password?" link

Not one of the 15, but it is an anchor that goes nowhere: on the app login screen the link is
`href="#"` (PREVIEW-QA-2 N3, defect D5). The reason is worse than a broken href. Every reset route
on base is admin-driven and needs a session:

| Route | Roles |
| --- | --- |
| `POST /api/admin/users/:id/reset-password` | `system_admin`, `back_office` (`server/password-reset-routes.ts:43`) |
| `POST /api/dmc/users/:id/reset-password` | `master_agency` (`:44`) |
| `GET /api/dmc/users` | `master_agency` (`:27`) |

So a logged-out user has nothing to call: there is no self-service request endpoint and no reset
mail. That makes D5 a product decision, not a link fix. Two honest options:

1. Keep the admin-only model and replace the link with copy: "ask your operator or DMC admin to
   reset the password". One line in `web/`, no server work, removes a control that lies.
2. Build self-service: `POST /api/auth/password-reset/request` + a token table + a mail template
(the mail module has four English-only templates today, see `docs/analysis/MAIL-I18N.md`, PR #843).
   That is a V1-scope question for Claude, not a QA fix.

Option 1 is what this sheet recommends for the preview; option 2 belongs in the roadmap.

## 4. Acceptance checks (no code access needed)

| # | Check | Pass condition |
| --- | --- | --- |
| A1 | `document.getElementById("hotel-wholesale")` on `/ai-first-solutions.html` | returns an element, not null |
| A2 | click each of the 15 nav anchors and each of the 15 cards | URL hash changes, detail renders, `document.activeElement`/scroll lands on the article |
| A3 | open `https://<site>/ai-first-solutions.html#tours-activities` directly in a fresh tab | detail for Tours & Activities renders without a click |
| A4 | `curl -I https://<site>/robots.txt` | `200`, `content-type: text/plain`, body starts `User-agent:` |
| A5 | `curl -I https://<site>/sitemap.xml` | `200`, `content-type` XML, body parses as a urlset |
| A6 | `curl -I https://<site>/no-such-page-xyz` | `404`, not `200 text/html` |
| A7 | login screen: the password help text | either a working request form or the "ask your admin" copy; no `href="#"` |

## 5. Out of scope

- Site chrome languages (PREVIEW-QA-2 D2: TR+EN only, no `data-ar`/`data-ru`, S1-242) — that is a
  separate site task; `docs/analysis/SITE_I18N_AR_RU.md` (PR #773) holds the string table.
- Which build the preview serves (D1). Until that is settled, every check above runs against
  `ui/claude-pc-site-fix`, the build the preview actually returns.
- The hidden 1.55 MB icon and the 385 KB header SVG (D8) — measured in
  `docs/analysis/PERF-ICONS.md` (PR #824, folded into family PR #982).
