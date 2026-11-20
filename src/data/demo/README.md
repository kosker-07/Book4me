# Demo verisi (kurgusal)

Bu klasördeki dosyalar **yalnızca çevrimdışı demo ve test** içindir. Tüm otel,
sözleşme, uçuş ve acente kayıtları **kurgusaldır**; gerçek firma, marka veya
kişilerle bağlantısı yoktur. Üretim verisi yerine kullanılmaz.

| Dosya | İçerik |
| --- | --- |
| `hotels.csv` | 40 otel: Antalya, Bodrum, Dubai, Hurghada, Istanbul |
| `hotel-contract-sample.csv` | 5 sözleşme; her satır bir oda × pansiyon net fiyatı |
| `flights.csv` | 20 uçuş: 10 charter + 10 tarifeli |
| `agencies.csv` | 3 DMC + 9 alt acente |

## Sütunlar

- `hotels.csv`: `hotel_id,name,city,region,stars,board_types,room_types,child_age_bands`
  — çoklu değerler `|` ile ayrılır.
- `hotel-contract-sample.csv`:
  `contract_id,hotel_id,hotel_name,season_from,season_to,room_type,board,net_price_eur,release_days,min_stay,cancellation_terms,stop_sale`
  — `net_price_eur` boşsa satır bilinçli olarak satışa kapalıdır ve `stop_sale`
  nedeni dolu olur. Fiyatlar kişi/gece net EUR'dur.
- `flights.csv`: `flight_id,type,airline,route,days,aircraft,baggage_kg,net_fare_eur,cancellation_type`
  — `type` = `charter` ya da `scheduled`; `route` AAA-BBB havalimanı kodları;
  `cancellation_type` = `tam no-show`, `iptal edilebilir` ya da `kısmi iptal`.
- `agencies.csv`: `agency_id,parent_id,name,kind,city,country,nationality_examples,residence_examples`
  — `kind` = `dmc` ya da `sub`; alt acentede `parent_id` dolu olur, DMC'de boştur.
  Uyruk/ikamet örnekleri `|` ile ayrılmış ISO2 ülke kodlarıdır.

Doğrulama: `node tests/demo-data.js`
