# Demo verisi (kurgusal)

Bu klasördeki dosyalar **yalnızca çevrimdışı demo ve test** içindir. Tüm otel ve
sözleşme kayıtları **kurgusaldır**; gerçek firma, marka veya
kişilerle bağlantısı yoktur. Üretim verisi yerine kullanılmaz.

| Dosya | İçerik |
| --- | --- |
| `hotels.csv` | 40 otel: Antalya, Bodrum, Dubai, Hurghada, Istanbul |
| `hotel-contract-sample.csv` | 5 sözleşme; her satır bir oda × pansiyon net fiyatı |

## Sütunlar

- `hotels.csv`: `hotel_id,name,city,region,stars,board_types,room_types,child_age_bands`
  — çoklu değerler `|` ile ayrılır.
- `hotel-contract-sample.csv`:
  `contract_id,hotel_id,hotel_name,season_from,season_to,room_type,board,net_price_eur,release_days,min_stay,cancellation_terms,stop_sale`
  — `net_price_eur` boşsa satır bilinçli olarak satışa kapalıdır ve `stop_sale`
  nedeni dolu olur. Fiyatlar kişi/gece net EUR'dur.

Doğrulama: `node tests/demo-data.js`
