# Ajan 14: API yetki sınırları ve girdi doğrulama

## Özet
Kapıdan geçildikten sonra üç rol (oturumsuz, personel, yönetici) ile 83 istek gönderildi: 401/403 yetki kontrolleri, personel ve yönetici uçları, geçersiz JSON, yanlış Content-Type, eksik ve yanlış türdeki alanlar, 600 KB gövde, negatif/çok büyük/metin id'ler ve SQL benzeri girdiler. Yetki sınırları beklenen şekilde çalıştı; hiçbir istek 500 dönmedi, sunucu testlerden sonra da sağlıklı yanıt verdi. Bulunan sorunlar düşük önemde: yetki kontrolünün gövde ayrıştırmasından sonra çalışması ve serde/Rust hata metinlerinin istemciye dönmesi.

Test verisi: şirket "A14 Yetki Sinir Testi" (yönetici + tek personel oturumu). Hiçbir içerik veya engel oluşturulmadı/silinmedi; personel uçlarından gelen POST /api/items 403 döndü ve sonrasında içerik listesi boş kaldı. Yönetici girişinde SQL benzeri ad ile tek bir başarısız giriş denemesi yapıldı (sahte bir hesap anahtarına sayılır).

## Bulunan hatalar
### [Düşük] Yetki kontrolü gövde ayrıştırmasından sonra yapılıyor; yetkisiz istek 403 yerine 422 / 400 alıyor
- Adımlar: 1. Personel oturumuyla `POST /api/sessions/2/ban` gövde `{}` (Content-Type: application/json) gönder. 2. Oturumsuz `POST /api/items`'a bozuk JSON gövde `{"kind":` gönder.
- Beklenen: Yetkisiz istekler gövde ne olursa olsun 403 (personel) / 401 (oturumsuz) dönmeli.
- Olan: 1. 422 "missing field `duration`" (403 yerine). 2. 400 "Failed to parse the request body as JSON" (401 yerine). Geçerli gövdeyle 403/401 dönüyor (diğer tüm uçlarda gözlendi).
- Kanıt: Tablo, personel bölümünde 13. satır; oturumsuz bölümde 10. satır. Kaynak: `src/lib.rs` `ban_session` ve `create_item` imzaları (`Json<...>` çıkarıcısı, `require_*` çağrısından önce).
- Not: Personel geçerli bir `duration` ile ban isteği göndermedi; bu durumda 403 beklenir ama doğrulanamadı.

### [Düşük] Serde/Rust iç hata metinleri ve düz metin id hataları istemciye dönüyor
- Adımlar: 1. Yönetici oturumuyla `POST /api/items` gövde `{"kind":5,...}` gönder. 2. `DELETE /api/items/abc` gönder. 3. `PUT /api/settings` gövde `{"period":"abc"}` gönder.
- Beklenen: Kısa, kullanıcıya yönelik ve tutarlı JSON hata gövdesi (`{"error": "..."}`).
- Olan: Gövde "expected struct NewItem", "expected u64", "EOF while parsing a value at line 1 column 8" gibi iç tip adlarını ve satır/sütun bilgisini döndürüyor. Yol id hataları ise `Invalid URL: Cannot parse \`abc\` to a \`i64\`` düz metin olarak geliyor; uygulamanın diğer hataları `{"error": ...}` biçiminde. 
- Kanıt: Tablo, yönetici doğrulama bölümündeki 422 ve 400 satırları (ör. `items-kind-sayi`, `settings-period-metin`, `items-id-metin-sil`).

## Çalışan şeyler
- Oturumsuz (kapı çerezi var): `/api/me`, `/api/items`, `/api/code`, `/api/sessions`, `/api/bans`, `/api/messages`, `POST /api/items`, `POST /api/sessions/lockdown`, `PUT /api/settings` → hepsi 401.
- Personel: `/api/code`, `/api/sessions`, `POST /api/items` (geçerli şekilli gövde), `DELETE /api/items/1`, `PUT /api/settings`, `/api/bans`, `POST /api/sessions/lockdown`, `POST /api/sessions/revoke`, `promote`, `demote`, `DELETE /api/sessions/2`, `DELETE /api/bans/1` → hepsi 403. Personel `/api/me`, `/api/items`, `/api/messages` → 200 ve rol "staff".
- Yönetici girdi doğrulama: geçersiz JSON → 400; Content-Type eksik veya yanlış (text/plain, form) → 415; eksik alan, yanlış tür, dizi, null → 422; `period` 5 / 1800.5 / -1 / çok büyük → 400 veya 422 ("30 veya 60 dakika" mesajı dahil); geçersiz `kind` (SQL benzeri ve NUL içeren dahil) ve bozuk `iv` → 400.
- 600 KB gövde (`/api/items` ve `/api/messages`) → 400 ("çok büyük" mesajıyla) — 413 değil ama 4xx, kabul edilebilir.
- Negatif, 0, çok büyük (i64 taşması), ondalık ve metin id'ler: negatif/0 → 404 ("İçerik bulunamadı"), taşan/metin/ondalık → 400. Hiçbiri 500 değil.
- SQL benzeri girdiler: `?kind=' OR 1=1 --` (ham ve URL kodlu) → 200 ve boş liste (parametreli sorgu; enjeksiyon yok); `/api/messages?id=...` → 200; yol içinde SQL benzeri değer → 405.
- Aşırı uzun sorgu dizesi (20 KB) → 431 (4xx). Bilinmeyen uç → 404; yanlış yöntem → 405.
- Testlerden sonra yönetici oturumu, `/api/me`, `/api/code`, `/api/sessions` ve `/api/bans` 200 döndü; sunucu çökmedi, JS sayfa hatası oluşmadı.

## Öneriler (hata olmayan iyileştirmeler)
- Yetki kontrolünü (oturum + rol) gövde çıkarıcılarından önce yapın ya da tüm yetki hatalarını gövdeden bağımsız tutun; böylece uç yapısı yetkisiz istemciye ayrıntı vermez.
- Hata gövdelerini tek biçimde `{"error": "..."}` yapın; serde mesajlarını istemciye göstermeyin, yalnızca sunucu günlüğüne yazın.
- Giriş yanıtındaki `attempts_left` alanı, bilinmeyen şirket adlarında da geçerli olduğu için sayaç bilgisi sızdırıyor; gerekli değilse kaldırılabilir (bilgi amaçlı).
- 600 KB üstü gövdeler için 413 Payload Too Large döndürmek HTTP anlamıyla daha uyumlu olur.

## Ek: istek tabloları (kapı çerezi ile, X-Forwarded-For: 10.0.0.14)
Gövde uzunlukları: 600 KB olanlar ct = 'A' × 614400. Yönetici doğrulama istekleri hiçbir veriyi değiştirmeyecek şekilde seçildi.

### Oturumsuz (kapı çerezi var, oturum yok) → beklenen 401

| # | Senaryo | Yöntem | Yol | CT | Durum | Gövde (kısaltılmış) |
|---|---|---|---|---|---|---|
| 1 | oturumsuz | GET | `/api/me` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 2 | oturumsuz | GET | `/api/items` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 3 | oturumsuz | GET | `/api/code` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 4 | oturumsuz | GET | `/api/sessions` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 5 | oturumsuz | GET | `/api/bans` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 6 | oturumsuz | GET | `/api/messages` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 7 | oturumsuz | POST | `/api/items` | application/json | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 8 | oturumsuz | POST | `/api/sessions/lockdown` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 9 | oturumsuz | PUT | `/api/settings` | application/json | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |
| 10 | oturumsuz-bozuk-json | POST | `/api/items` | application/json | 400 | `Failed to parse the request body as JSON: kind: EOF while parsing a value at line 1 column 8` |
| 11 | oturumsuz-bozuk-json | DELETE | `/api/items/1` | - | 401 | `{"error":"Oturum bulunamadı veya süresi doldu."}` |

### Personel oturumu (yönetici uçları → beklenen 403; okuma → 200)

| # | Senaryo | Yöntem | Yol | CT | Durum | Gövde (kısaltılmış) |
|---|---|---|---|---|---|---|
| 1 | personel-okuma | GET | `/api/me` | - | 200 | `{"company":"A14 Yetki Sinir Testi","display_name":"Test Personel","period":1800,"role":"staff"}` |
| 2 | personel-okuma | GET | `/api/items` | - | 200 | `{"items":[]}` |
| 3 | personel-okuma | GET | `/api/messages` | - | 200 | `{"messages":[]}` |
| 4 | personel-yonetici | GET | `/api/code` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 5 | personel-yonetici | GET | `/api/sessions` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 6 | personel-yonetici | POST | `/api/items` | application/json | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 7 | personel-yonetici | DELETE | `/api/items/1` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 8 | personel-yonetici | PUT | `/api/settings` | application/json | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 9 | personel-yonetici | GET | `/api/bans` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 10 | personel-yonetici | POST | `/api/sessions/lockdown` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 11 | personel-yonetici | POST | `/api/sessions/revoke` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 12 | personel-yonetici | POST | `/api/sessions/2/ban` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `duration` at line 1 column 2` |
| 13 | personel-yonetici | POST | `/api/sessions/2/promote` | - | 403 | `{"error":"Bu işlem yalnızca ana yöneticiye açıktır."}` |
| 14 | personel-yonetici | POST | `/api/sessions/2/demote` | - | 403 | `{"error":"Bu işlem yalnızca ana yöneticiye açıktır."}` |
| 15 | personel-yonetici | DELETE | `/api/sessions/2` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |
| 16 | personel-yonetici | DELETE | `/api/bans/1` | - | 403 | `{"error":"Bu işlem yalnızca yöneticilere açıktır."}` |

### Yönetici oturumu: girdi doğrulama (hepsi geçersiz girdi; hiçbiri veri değiştirmemeli) → beklenen 4xx

| # | Senaryo | Yöntem | Yol | CT | Durum | Gövde (kısaltılmış) |
|---|---|---|---|---|---|---|
| 1 | items-bozuk-json | POST | `/api/items` | application/json | 400 | `Failed to parse the request body as JSON: kind: EOF while parsing a value at line 1 column 8` |
| 2 | items-yanlis-ct | POST | `/api/items` | text/plain | 415 | `Expected request with `Content-Type: application/json`` |
| 3 | items-form-ct | POST | `/api/items` | application/x-www-form-urlencoded | 415 | `Expected request with `Content-Type: application/json`` |
| 4 | items-ct-yok | POST | `/api/items` | - | 415 | `Expected request with `Content-Type: application/json`` |
| 5 | items-eksik-alan | POST | `/api/items` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `iv` at line 1 column 17` |
| 6 | items-bos-nesne | POST | `/api/items` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `kind` at line 1 column 2` |
| 7 | items-dizi | POST | `/api/items` | application/json | 422 | `Failed to deserialize the JSON body into the target type: invalid length 0, expected struct NewItem with 3 elements at line 1 colu` |
| 8 | items-null | POST | `/api/items` | application/json | 422 | `Failed to deserialize the JSON body into the target type: invalid type: null, expected struct NewItem at line 1 column 4` |
| 9 | items-kind-sayi | POST | `/api/items` | application/json | 422 | `Failed to deserialize the JSON body into the target type: kind: invalid type: integer `5`, expected a string at line 1 column 9` |
| 10 | items-gecersiz-kind-sqli | POST | `/api/items` | application/json | 400 | `{"error":"Geçersiz içerik türü."}` |
| 11 | items-iv-bozuk | POST | `/api/items` | application/json | 400 | `{"error":"Şifreli içerik geçersiz veya çok büyük."}` |
| 12 | items-nul-byte | POST | `/api/items` | application/json | 400 | `{"error":"Geçersiz içerik türü."}` |
| 13 | items-600KB | POST | `/api/items` | application/json | 400 | `{"error":"Şifreli içerik geçersiz veya çok büyük."}` |
| 14 | settings-period-metin | PUT | `/api/settings` | application/json | 422 | `Failed to deserialize the JSON body into the target type: period: invalid type: string "abc", expected u64 at line 1 column 15` |
| 15 | settings-period-5 | PUT | `/api/settings` | application/json | 400 | `{"error":"Kod yenilenme süresi 30 veya 60 dakika olmalıdır."}` |
| 16 | settings-period-ondalik | PUT | `/api/settings` | application/json | 422 | `Failed to deserialize the JSON body into the target type: period: invalid type: floating point `1800.5`, expected u64 at line 1 co` |
| 17 | settings-period-negatif | PUT | `/api/settings` | application/json | 422 | `Failed to deserialize the JSON body into the target type: period: invalid value: integer `-1`, expected u64 at line 1 column 12` |
| 18 | settings-period-buyuk | PUT | `/api/settings` | application/json | 422 | `Failed to deserialize the JSON body into the target type: period: invalid type: floating point `1e+26`, expected u64 at line 1 col` |
| 19 | settings-rotate-metin | PUT | `/api/settings` | application/json | 422 | `Failed to deserialize the JSON body into the target type: rotate_secret: invalid type: string "evet", expected a boolean at line 1` |
| 20 | settings-bozuk-json | PUT | `/api/settings` | application/json | 400 | `Failed to parse the request body as JSON: EOF while parsing an object at line 1 column 1` |
| 21 | settings-ct-yok | PUT | `/api/settings` | - | 415 | `Expected request with `Content-Type: application/json`` |
| 22 | messages-bozuk-json | POST | `/api/messages` | application/json | 400 | `Failed to parse the request body as JSON: to: EOF while parsing a value at line 1 column 6` |
| 23 | messages-600KB | POST | `/api/messages` | application/json | 400 | `{"error":"Mesaj geçersiz veya çok uzun."}` |
| 24 | messages-eksik-alan | POST | `/api/messages` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `iv` at line 1 column 2` |
| 25 | login-owner-eksik | POST | `/api/login/owner` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `auth_key` at line 1 column 12` |
| 26 | login-owner-sqli-ad | POST | `/api/login/owner` | application/json | 401 | `{"attempts_left":3,"error":"Şirket adı veya yönetici parolası hatalı."}` |
| 27 | login-staff-tip-yanlis | POST | `/api/login/staff` | application/json | 422 | `Failed to deserialize the JSON body into the target type: name: invalid type: integer `5`, expected a string at line 1 column 9` |
| 28 | login-staff-kisa-ad | POST | `/api/login/staff` | application/json | 400 | `{"error":"Lütfen adınızı ve soyadınızı girin."}` |
| 29 | login-staff-eksik | POST | `/api/login/staff` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `code` at line 1 column 18` |
| 30 | companies-eksik | POST | `/api/companies` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `auth_key` at line 1 column 20` |
| 31 | companies-period-metin | POST | `/api/companies` | application/json | 422 | `Failed to deserialize the JSON body into the target type: period: invalid type: string "abc", expected u64 at line 1 column 102` |
| 32 | items-id-negatif-ack | POST | `/api/items/-1/ack` | - | 404 | `{"error":"İçerik bulunamadı."}` |
| 33 | items-id-0-ack | POST | `/api/items/0/ack` | - | 404 | `{"error":"İçerik bulunamadı."}` |
| 34 | items-id-metin-ack | POST | `/api/items/abc/ack` | - | 400 | `Invalid URL: Cannot parse `abc` to a `i64`` |
| 35 | items-id-negatif-sil | DELETE | `/api/items/-1` | - | 404 | `{"error":"İçerik bulunamadı."}` |
| 36 | items-id-cok-buyuk-sil | DELETE | `/api/items/99999999999999999999999` | - | 400 | `Invalid URL: Cannot parse `99999999999999999999999` to a `i64`` |
| 37 | items-id-metin-sil | DELETE | `/api/items/abc` | - | 400 | `Invalid URL: Cannot parse `abc` to a `i64`` |
| 38 | items-id-ondalik-sil | DELETE | `/api/items/1.5` | - | 400 | `Invalid URL: Cannot parse `1.5` to a `i64`` |
| 39 | bans-id-metin-sil | DELETE | `/api/bans/abc` | - | 400 | `Invalid URL: Cannot parse `abc` to a `i64`` |
| 40 | bans-id-negatif-sil | DELETE | `/api/bans/-1` | - | 404 | `{"error":"Engel bulunamadı."}` |
| 41 | sessions-id-negatif-ban | POST | `/api/sessions/-1/ban` | application/json | 422 | `Failed to deserialize the JSON body into the target type: missing field `duration` at line 1 column 2` |
| 42 | sessions-id-metin-sil | DELETE | `/api/sessions/abc` | - | 404 | `{"error":"Oturum bulunamadı."}` |
| 43 | sessions-id-cok-buyuk-promote | POST | `/api/sessions/99999999999999999999999/promote` | - | 404 | `{"error":"Oturum bulunamadı."}` |
| 44 | items-query-sqli | GET | `/api/items?kind=' OR 1=1 --` | - | 200 | `{"items":[]}` |
| 45 | items-query-sqli-url | GET | `/api/items?kind=%27%20OR%201%3D1%20--` | - | 200 | `{"items":[]}` |
| 46 | items-query-cok-uzun | GET | `/api/items?kind=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA` | - | 431 | `` |
| 47 | messages-query-sqli | GET | `/api/messages?id=' OR 1=1 --` | - | 200 | `{"messages":[]}` |
| 48 | yontem-yanlis | PATCH | `/api/me` | - | 405 | `` |
| 49 | bilinmeyen-uc | GET | `/api/yok` | - | 404 | `` |
| 50 | yol-sondaki-bolu | GET | `/api/items/%00` | - | 405 | `` |
| 51 | yol-sqli | GET | `/api/items/' OR 1=1 --` | - | 405 | `` |

### Sunucu sağlığı (testlerden sonra)

| # | Senaryo | Yöntem | Yol | CT | Durum | Gövde (kısaltılmış) |
|---|---|---|---|---|---|---|
| 1 | saglik | GET | `/api/me` | - | 200 | `{"company":"A14 Yetki Sinir Testi","display_name":"Yönetim","period":1800,"plan":"yillik","role":"owner","trial_until":1796832104}` |
| 2 | saglik | GET | `/api/items` | - | 200 | `{"items":[]}` |
| 3 | saglik | GET | `/api/code` | - | 200 | `{"code":"836825","period":1800,"remaining":1663}` |
| 4 | saglik | GET | `/api/sessions` | - | 200 | `{"sessions":[{"created_at":1795622510,"display_name":"Test Personel","id":"f274b45c180f7b4c","last_seen":1795622521,"me":false,"ro` |
| 5 | saglik | GET | `/api/bans` | - | 200 | `{"bans":[]}` |
