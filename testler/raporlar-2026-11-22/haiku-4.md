# haiku-4 — Personel — Personel yetki sınırları ve girdi güvenliği
## Özet: 7 test grubu (18 kontrol), 7 geçti, 0 kaldı. Kritik sorun yok. 3 düşük önemde not.

Kapsam: yalnızca localhost:8090 (Test A.Ş.). Yönetici parolası kullanılmadı, yanlış şifre denemesi yapılmadı, Test A.Ş.'de personel çıkarma / şifre yenileme / süre ayarı yapılmadı. Kaynak kod yalnızca okundu.

## Testler

| test | beklenen | sonuç | durum |
|---|---|---|---|
| 1a. Personel çerezi ile GET /api/code, GET /api/sessions, DELETE /api/items/1, DELETE /api/sessions/0123456789abcdef | 403 | 403 (yönetici mesajı) | GEÇTİ |
| 1b. POST /api/items (geçerli şekilli gövde) | 403 | 403 | GEÇTİ |
| 1c. PUT /api/settings | 403 | 403 (yalnızca ana yönetici) | GEÇTİ |
| 1d. POST /api/sessions/revoke | 403 | 403 | GEÇTİ |
| 1e. POST /api/sessions/0123456789abcdef/promote | 403 | 403 (yalnızca ana yönetici) | GEÇTİ |
| 2. Çerezsiz GET /api/items, GET /api/me | 401 | 401, 401 | GEÇTİ |
| 3. Giriş Set-Cookie: HttpOnly, SameSite=Strict | var | `kale_sid=…; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200` (Secure yok, bkz. Ö-2) | GEÇTİ |
| 4. CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy (giris.html) | var | CSP (default-src 'self', frame-ancestors 'none' vb.), `DENY`, `nosniff`, `no-referrer` | GEÇTİ |
| 5. Kötü veri ile içerik ekleme (personel) | 403 (yetki önce) | 403 geçerli gövdeyle; boş gövdede 422 (bkz. Ö-1) | GEÇTİ |
| 6. Adı `<img src=x onerror=alert(1)>` olan personel: kullanıcı kartı düz metin, alert yok | düz metin, alert yok | `#me-name` metni birebir; `img[src="x"]` sayısı 0; dialog 0 | GEÇTİ |
| 7. Girişten sonra URL'de #davet yok; anahtar localStorage'da | yok / var | URL `giris.html` (hash yok); anahtar `kale.dk.test a.ş.` altında | GEÇTİ |

Not: Test 6'da yönetici listesindeki görünüm doğrudan doğrulanmadı (yönetici girişi yok). Kod incelemesi: panel.js satır 289-302 adı `esc()` ile kaçışlıyor, kullanıcı kartı `textContent` ile yazılıyor. Yönetici tarafı için sonnet testçilerine bkz. `/home/user/kale-test/ajanlar/haiku-4/NOT-sonnet-testciler.txt`.

## Bulunan sorunlar

1. **Ö-1 — düşük.** POST /api/items, gövde eksikken yetki kontrolünden önce JSON ayrıştırması yapılıyor. Adımlar: personel veya anonim, boş `{}` gövdesi. Beklenen: 401/403. Gerçekleşen: 422 ("missing field `kind`"). İki turda da aynı. Yetki aşımı değil (anonim de aynı yanıtı alıyor), ama uç hangi yetkiye sahip olduğunu gövde doğrulamasından önce söylemiyor. Kanıt: `ajanlar/haiku-4/api.js` çıktısı; kaynak `src/main.rs` satır 815-820 (`Json(req)` extractor `require_manager`'dan önce).
2. **Ö-2 — düşük (yerel ortamda beklenen).** Oturum çerezinde `Secure` bayrağı yok. Kaynakta `KALE_SECURE=1` ile açılıyor (`src/main.rs` satır 811). Yerelde normal; canlıda bu değişkenin açık olduğu doğrulanmalı.
3. **Ö-3 — düşük.** Statik sayfalarda (giris.html) `Cache-Control` başlığı yok; API yanıtlarında `no-store` var. Hassas veri statik sayfada değil, bu yüzden düşük.

## Öneriler (kısa)
- Ö-1: JSON gövdesini yetki kontrolünden sonra ayrıştırmak ya da yetkisiz istekte her zaman 401/403 dönmek (önce `require_manager`'ı çağıracak bir extractor/sarmalayıcı).
- Ö-2: Canlı dağıtımda `KALE_SECURE=1` olduğunu bir kontrol listesine ekleyin.
- Ö-3: Statik yanıtlara `Cache-Control: no-cache` eklenebilir (isteğe bağlı).

## Kanıt (ekran görüntüleri ve dosyalar)
- `/home/user/kale-test/ajanlar/haiku-4/01-giris-formu.png` — giriş formu (davet sonrası)
- `/home/user/kale-test/ajanlar/haiku-4/02-panel.png` — personel paneli
- `/home/user/kale-test/ajanlar/haiku-4/03-xss-kullanici-karti.png` — XSS adlı kullanıcının kartı (düz metin)
- Betikler: `/home/user/kale-test/ajanlar/haiku-4/api.js`, `baslik.js`, `xss.js`, `giris.js`
