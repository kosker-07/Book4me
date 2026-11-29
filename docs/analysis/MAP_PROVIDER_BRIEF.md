# MAP-PROVIDER-BRIEF — map view and map-area / distance search

| field | value |
| --- | --- |
| Task | #1016 MAP-BRIEF, item 6 of SEARCH-GAP (#1002 `M2_STATUS.md`) |
| Milestone | M2, due 2026-12-14 |
| Base | `claude/clever-thompson-awnwcc` @ `a39becf4` |
| Date | 2026-11-26 |
| Lane | SERHAT (analysis only) |
| Scope | Decision brief. No code, no dependency added, no vendor account created. |
| Status | PROPOSAL — the owner picks the row in section 7. |

## 1. What the spec asks for

Three sentences of the search engine spec decide this brief:

- §3.1 `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md:64` — "Koordinat, harita alanı ve mesafe
  bazlı arama" is the fifth location type the engine must support.
- §3.3 `:90` — "Merkeze, havalimanına veya seçilen noktaya mesafe" is a filter.
- §3.3 `:91` — "Harita alanı" (map area) is a filter.
- §3.1 `:66` — search must be multilingual, so the map has to render Turkish, English, Arabic and
  Russian place names.

And one rule that constrains the build more than the vendor choice does, §3.3 `:93`:

> Filtre sonucu, tedarikçi verisinin eksik olduğu durumlarda yanlış kesinlik üretmemelidir.
> Bilinmeyen özellik, varmış veya yokmuş gibi değerlendirilmemelidir.

Read as a requirement on distance: an offer whose hotel has no verified coordinate must be
**excluded from the distance filter**, not treated as "far from the centre". Both a map view and a
distance filter therefore need a coordinate for every hotel we sell, and that coordinate must be
stored permanently so the same hotel filters the same way on every search.

## 2. What we have today (the gap is data, not the map widget)

| item | state at `a39becf4` | anchor |
| --- | --- | --- |
| Our own hotel coordinates | none. `hotels` has `location text` and nothing geo | `server/migrations/001_initial.sql:22-34` |
| Supplier coordinates | exist, as `numeric(9,6)` | `server/migrations/086_supplier_content.sql:20-21` |
| Can supplier coordinates serve our hotels? | no. Those rows are the supplier's catalogue (`supplier_hotels`), linked to ours only by the test-only mapping (#285 keeps `our_code` NULL in Test), and Hotelbeds Test has no production hotel set | `086_supplier_content.sql:11-30` |
| City / region rows | LOC1 (#349, `feature/loc1-location-lookup`) derives city from `hotels.location` text plus airports; it produces no region rows and no coordinates | PR #349 |
| Geo facets in the filter engine | none. #747 `server/search-filters.ts` carries price, board, star, amenity and text only | PR #747 |
| Map library anywhere in `web/` | none (`git grep -i "leaflet\|maplibre\|mapbox\|google.maps" -- web` = 0 files) | `web/` |
| Delivery model | `tools/build.js:17` inlines every `web/*.js` into one `dist/index.html` (~1.68 MB), so a map library lands in the page payload | `tools/build.js:17` |

Consequence: whichever provider is chosen, the work starts with a **geocoding pass over our hotel
set** and a `hotels.latitude/longitude` column. The pilot set is small: 40 hotels in
`src/data/demo/hotels.csv`, and the pilot briefs assume a few hundred real rows. That is a one-off job
of hundreds of requests, not a service.

## 3. Options

Cost columns use the volume model in section 4. "RTL names" asks whether Arabic place labels render.

| # | Option | Licence | Pilot / month | 10x / month | Self-host, offline | RTL names | Store coordinates permanently | Ops burden |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| A | OpenStreetMap raster tiles + Leaflet | ODbL data + BSD-2 code | $0 | $0 | No: tiles come from OSMF, policy forbids prefetch and offline use | Yes, if the tile style carries them | Yes (OSM data, attribution) | None, but no SLA |
| B | Self-hosted Protomaps PMTiles + MapLibre GL JS (R2 + CDN) | ODbL data + BSD-3 code | ~$0 (within free tier) | ~$0.30 | Yes, fully | Yes, with a glyph set that has Arabic | Yes | Monthly tile rebuild script |
| C | Mapbox (GL JS Map Loads + Permanent Geocoding) | Commercial | $0 | $0 (free to 50k loads) | No | Yes (`name_*` fields per language) | Yes, but only via the Permanent Geocoding product | None, contract + card |
| D | Google Maps (Dynamic Maps + Geocoding) | Commercial | $0 | $126 | No | Local names only by default | **No: 30-day cap** | None, contract |

### A — OpenStreetMap tiles + Leaflet

Free and instant: no account, no key, one 42 KB gzip script. The OSMF tile policy is the limit, not
the price: capacity is donation-funded, availability is "best-effort", there is **no SLA**, bulk
download and prefetch are forbidden, tiles must be cached at least 7 days, and access can be blocked
without notice. Fine for a pilot demo in front of seven users, wrong for a product that promises a map
on every search.

### B — Protomaps PMTiles behind MapLibre GL JS, served from Cloudflare R2

One file per region (PMTiles), served as a static object; MapLibre reads byte ranges over HTTP, so
there is no tile server to run. Storage is a Turkey-sized extract, roughly 0.5 to 1.5 GB as an
estimate, inside R2's 10 GB free tier; R2 charges nothing for egress; reads are Class B operations at
$0.36 per million. Code is BSD-3 (MapLibre, PMTiles) and data is ODbL, both compatible with the owner
rules. This is the only option that keeps every map request inside our own infrastructure and works
with no network to a third party.

### C — Mapbox

The most mature web map, and free until 50,000 map loads per month; 50,001-100,000 costs $5 per 1,000.
Two licence points matter: Mapbox GL JS from v2 onward ships under Mapbox's own terms (MapLibre is the
BSD fork), and permanently storing geocoded coordinates requires the **Permanent Geocoding** product
which has **no free tier** ($5 per 1,000 from the first request, credit card or enterprise contract,
"for your own personal or business use, cannot be used for distribution or sublicense").

### D — Google Maps

Cheapest-looking free tier (10,000 Dynamic Maps events per month is plenty at pilot), then $7 per
1,000. It fails our data model, not our budget: Google's Geocoding API policy allows cached latitude
and longitude for **up to 30 consecutive calendar days**, after which the cached coordinates must be
deleted, and "Geocoding API results displayed on a map must be shown on a Google Map". A permanent
`hotels.latitude` column is therefore not permitted with Google geocoding, and Google geocoding cannot
feed an OSM or MapLibre map. Google is only viable if the whole map layer becomes Google.

## 4. Cost model

Assumptions, from the pilot definition (7 pilot logins, 20 search sessions per user per workday, the
map opened once per session, 20 workdays):

| scenario | map opens per month | basis |
| --- | --- | --- |
| Pilot | 2,800 | 7 users x 20 sessions x 20 days |
| 10x volume | 28,000 | 70 users, same behaviour |

| option | pilot | 10x | the step after that |
| --- | --- | --- | --- |
| A OSM + Leaflet | $0 | $0 | no cost lever, only the policy |
| B Protomaps + MapLibre on R2 | $0 (storage inside 10 GB free) | ~$0.30 (28,000 opens x ~30 tile reads = ~840k Class B ops) | storage grows with regions, egress stays free |
| C Mapbox | $0 | $0 (28,000 < 50,000 free) | 100,000 loads = $250/month |
| D Google | $0 | $126 (18,000 billable x $7/1,000) | 100,000 events = $700/month |

Two cost drivers this model leaves out, both worth knowing before the owner signs:

- **Mini-map on every result card.** 20 cards x 2,800 searches is 56,000 static images per month.
  Google Static Maps then costs about $92/month ($2 per 1,000 after 10,000 free); Mapbox Static
  Images about $6/month ($1 per 1,000 after 50,000 free); option B stays at storage cost. Do not put a
  thumbnail on the card without re-running this table.
- **Geocoding is one-off, not monthly.** 500 hotels at Mapbox Permanent pricing is $2.50; 5,000 hotels
  is $25. Self-hosted Nominatim is $0 and no vendor.

## 5. Privacy, residency and the owner's "no analytics" rule

- A and B keep the request path inside our own stack. No third party sees which agency searched which
  destination, and no user IP leaves the infrastructure. That is the natural reading of "plain
  HTML/CSS/JS, no analytics/tracking".
- C and D send one request per map view, with the user's IP address, to a US vendor. That is a
  processor relationship to document (KVKK/GDPR), and it is the same class of data the owner ruled
  out for analytics. It is not a blocker, but it is a decision, not an implementation detail.
- Every option needs the ODbL or vendor attribution line visible on the map. A and B need "©
  OpenStreetMap contributors".

## 6. What must be built before any map appears (same for all four options)

1. `hotels.latitude`, `hotels.longitude` (`numeric(9,6)`), plus an index, is a server migration — out
   of this lane, so this brief only names the shape.
2. A one-off geocoding run over the hotel set, with a human review step: a wrong coordinate silently
   changes a price filter, and §3.3 `:93` forbids false precision.
3. A backfill rule for hotels that cannot be geocoded: they are excluded from the distance and
   map-area filters and the card shows no distance, rather than a guessed one.
4. Distance can be computed in SQL from the two columns (haversine) at pilot scale; PostGIS is not
   needed for a few thousand hotels and should not be added before it is measured.

## 7. Recommendation (proposal — owner decides)

**Self-host Protomaps PMTiles behind MapLibre GL JS on Cloudflare R2, and geocode the hotel set once
with Mapbox Permanent Geocoding.**

## 8. Why that one

- Cost is flat: about $0 at pilot and about $0.30/month at 10x, and a static thumbnail on every result
  card does not change it. Google's bill at 10x is $126/month before any thumbnail.
- It is the only option with no per-view vendor contract, so M2 does not block on a sales call or a
  credit card.
- Map requests and user IPs stay in our infrastructure, which matches the owner rules.
- It satisfies the storage requirement (permanent coordinates) and RTL labels (localized name fields
  plus an Arabic glyph set), which Google cannot do for coordinates.

## 9. Fallback and decision points

- If the owner wants zero ops before 14 Dec: pilot on option A (OSM raster + Leaflet). Accept in
  writing that there is no SLA and that it is demo-grade. Moving to B later is a style swap, not a
  rewrite, because both render in Leaflet or MapLibre from a URL template.
- Option C stays free below 50,000 map loads/month, so it remains the fallback if self-hosting tiles
  turns out to be more ops than the team wants. It needs a credit card and acceptance of a processor
  relationship.
- Do not choose D unless the entire map layer becomes Google, because of the 30-day coordinate cap.

## Sources (fetched 2026-11-26)

| source | what it proves |
| --- | --- |
| `https://developers.google.com/maps/billing-and-pricing/pricing` | Dynamic Maps: 10,000 free, then $7.00 per 1,000 at the first tier; Static Maps $2.00; Geocoding $5.00 |
| `https://developers.google.com/maps/documentation/geocoding/policies` | coordinates cacheable 30 days maximum; geocoding results must be displayed on a Google map; caching/scraping limits |
| `https://www.mapbox.com/pricing/` | Map Loads: 50,000 free, then $5.00 per 1,000; Static Images $1.00; Temporary Geocoding 100,000 free then $0.75 |
| `https://docs.mapbox.com/api/search/geocoding/` | Permanent results "allowed to be cached and stored indefinitely", require a card or enterprise contract |
| `https://operations.osmfoundation.org/policies/tiles/` | best-effort availability, no SLA, no bulk download or prefetch, 7-day cache, User-Agent and Referer required |
| `https://developers.cloudflare.com/r2/pricing/` | $0.015 per GB-month, 10 GB free, free egress, Class B $0.36 per million |
| `https://protomaps.com/docs/pmtiles` | PMTiles format, BSD/ODbL licensing, static-object hosting model |
| `https://github.com/Leaflet/Leaflet` | BSD-2-Clause |
| `https://github.com/maplibre/maplibre-gl-js` | BSD-3-Clause (`LICENSE.txt`) |

## Evidence for the code claims

| claim | anchor |
| --- | --- |
| `hotels` has no coordinate column | `server/migrations/001_initial.sql:22-34` |
| coordinates exist only on the supplier catalogue | `server/migrations/086_supplier_content.sql:20-21` |
| no map library in the web app | `git grep -i "leaflet\|maplibre\|mapbox\|google.maps" origin/claude/clever-thompson-awnwcc -- web` returns nothing |
| the web app is one inlined bundle | `tools/build.js:17` |
| spec requirements | `docs/Cloude_Book4me_Arama_Motoru_Teknik_Sartname.md:64`, `:66`, `:90`, `:91`, `:93` |
| filter engine has no geo facet | PR #747 `server/search-filters.ts` |
| location lookup has no coordinates | PR #349 `feature/loc1-location-lookup` |
