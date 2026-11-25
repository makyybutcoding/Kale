# sonnet-1 — Yönetici — İçerik yönetimi ve yönetici yetki sınırları
## Özet: 24 test, 21 geçti, 3 sorun (+1 doğrulanamadı)

## Testler
| test | beklenen | sonuç | durum |
|---|---|---|---|
| 2 duyuru + önemli duyuru oluştur (Türkçe, emoji, satır sonu) | yayınlanır, doğru görünür | ğüşıöçİ, 😀, 🚨, satır sonları doğru; "Önemli" etiketi var | GEÇTİ |
| 2 toplantı (gelecek + geçmiş), 2-3 veri | yayınlanır | oluştu | GEÇTİ |
| HTML/JS enjeksiyonu (img onerror, script, svg onload) duyuru/toplantı/veri başlık+metin+yer | düz metin | liste ve okuma penceresinde düz metin; alert tetiklenmedi, DOM'da img/script yok | GEÇTİ |
| Boş / yalnız boşluk başlık | hata mesajı | "Lütfen bir başlık girin." / tarayıcı required | GEÇTİ |
| Başlık 140 sınırı | 300 karakter yazılamaz | 140'ta kesiliyor; 140 başlık + 20000 metin, 50000 veri kabul edildi | GEÇTİ |
| Uzun kesintisiz metin düzeni | sayfa taşmamalı | sayfa 156451 px genişliyor | KALDI |
| Geçmiş toplantı "Geçmiş toplantılar"a düşer, gelecek olan düşmez | sadece geçmiş orada | gelecek toplantı DA geçmiş bölümünde tekrar görünüyor | KALDI |
| Veri araması (küçük/büyük harf Türkçe) | "şule"/"ŞULE" bulur; "iban" ile "IBAN" bulunur | şule/ŞULE 1 sonuç; "iban"/"İBAN" kayıtta "IBAN" için 0 sonuç | KALDI |
| Kategori filtresi (İletişim, Finans, Tümü) | doğru süzer | doğru (chip yeniden tıklayınca kapanmıyor, "Tümü" ile sıfırlanır; tasarım) | GEÇTİ |
| Listedeki çöp kutusu: Vazgeç | silmez | silmedi, yenileyince duruyor | GEÇTİ |
| Okuma penceresinde Sil: Vazgeç | silmez | silmedi (ama okuma penceresi kapanıyor, küçük UX) | GEÇTİ |
| Sil onayı, yenileme | kalıcı silinir | geri gelmedi (toplantı, veri) | GEÇTİ |
| DB'de items.ct düz metin yok | başlıklar geçmiyor | "Gelecek", "Telefon", "XSS", "Ahmet" yok; ct base64 AES-GCM. (Yalnız tür, yazar adı, tarih düz metin: tasarım) | GEÇTİ |
| PUT /api/settings | 403 | 403 | GEÇTİ |
| POST /api/sessions/<yönetici>/promote | 403 | 403 | GEÇTİ |
| DELETE /api/sessions/<başka yönetici> | 403 | 403 "Yöneticileri yalnızca ana yönetici çıkarabilir." | GEÇTİ |
| demote (ek) | 403 | 403 | GEÇTİ |
| GET /api/code, /api/sessions | 200 | 200 | GEÇTİ |
| Okunma sayısı artışı | personel okudukça artar | test sonunda hâlâ 0 (acks tablosu boş): personel testçileri henüz okumamış; yönetici okuması bilerek sayılmıyor (kaynak). Doğrulanamadı | -- |

(İlk sayım: yaklaşık 24 kontrol; yukarıdaki satırlar özetidir.)

## Bulunan sorunlar
1. **Geçmiş/yaklaşan toplantı ayrımı bozuk (orta)** — Adımlar: gelecek tarihli (15 Aralık 2026) toplantı oluştur, Toplantılar sayfasına git. Beklenen: yalnız yaklaşan listede. Gerçekleşen: aynı toplantı hem üstte hem "Geçmiş toplantılar" altında çıkıyor; geçmiş bölümü her toplantıyı içeriyor. Neden: `panel.js` viewToplanti'de `all.filter((m) => !up.includes(m))`; `meetings()` her çağrıda yeni nesne ürettiği için `includes` hep false. Kanıt: /home/user/kale-test/ajanlar/sonnet-1/02-toplanti.png. İki kez tekrarlandı.
2. **Kesintisiz uzun metin sayfayı yatayda taşırıyor (orta)** — Adımlar: 140 karakterlik boşluksuz başlık + 20000 karakterlik boşluksuz metinli duyuru. Beklenen: satır kırılır/kesilir. Gerçekleşen: belge genişliği 156451 px, liste kartları ve butonlar ekran dışına taşıyor; okuma penceresi içeriği de taşıyor (scrollWidth 2458 > 578). Ayrıca listede metin kısaltılmıyor (20000 karakterin tamamı). Bir yönetici bunu diğer personelin ekranını kullanılmaz hale getirebilir. Kanıt: 03-duyuru-viewport.png, 05-uzun-okuma.png, 10-uzun-veri.png. (Test verisi sonra silindi; uzun veri kaydı hâlâ duruyor olabilir.)
3. **Türkçe büyük/küçük harf aramasında "I/i" (düşük)** — `toLocaleLowerCase("tr-TR")` "IBAN"ı "ıban" yapar; "iban" araması bulmaz, "İBAN" yazınca da bulmaz. Latin kökenli büyük harfli metinlerde (IBAN, ID, ISO) arama kaçırıyor. Kanıt: arama çıktısı (iban 0, İBAN 0 sonuç).
4. **Okuma penceresinden Sil → Vazgeç (çok düşük)** — Onay açılmadan okuma penceresi kapanıyor; Vazgeç denince kullanıcı listeye dönüyor.

Tasarım gereği / sorun değil: yönetici okuması sayılmıyor; ct dışında tür/yazar/tarih düz metin; kategori chip'i aç-kapa değil.

## Öneriler
- up.includes yerine id karşılaştırması (`!up.some(u => u.id === m.id)`) kullan.
- Kartlara `overflow-wrap:anywhere` / `min-width:0`, listede metni kısalt (line-clamp).
- Aramada `toLocaleLowerCase("tr-TR")` yerine hem "tr" hem "en" küçük harf hallerini eşleştir veya normalize et.
- Okunma sayısı için personel testçileri okuduktan sonra tekrar bakılmalı (benim testimde veri oluşmadı).
