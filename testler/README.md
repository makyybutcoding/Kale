# Testler

## Birim testleri
`cargo test`: C++ şifre motoru (RFC 4231 / RFC 6238 test vektörleri), kademeli engel basamakları, Türkçe ad eşleştirme.

## Uçtan uca (Playwright, gerçek Rust sunucusu)
Her betik temiz bir veri klasörüyle çalışan bir sunucu bekler. İlk argüman, veritabanı ve ekran görüntülerinin yazılacağı klasördür.

```bash
cargo build
mkdir -p /tmp/k/kd /tmp/k/kb /tmp/k/shots
KALE_DATA=/tmp/k/kd PORT=8080 ./target/debug/kale &   # roller.js bu portu kullanır
KALE_DATA=/tmp/k/kb PORT=8093 ./target/debug/kale &   # engel.js ve duzeltmeler.js
node testler/e2e/roller.js /tmp/k        # 15 kontrol: yönetici atama, yetki sınırları, çıkarma
node testler/e2e/engel.js /tmp/k         # 24 kontrol: 30dk→1sa→3sa→1gün→1hafta→kalıcı, hesap bazlı
node testler/e2e/duzeltmeler.js /tmp/k   # 18 kontrol: 22 Kasım testinde bulunan hataların düzeltmeleri
KALE_DATA=/tmp/k/kc PORT=8094 ./target/debug/kale &
node testler/e2e/kart-ve-arama.js /tmp/k # 13 kontrol: uzun kategori etiketi taşması, kategorisiz kayıt araması
KALE_DATA=/tmp/k/ki PORT=8095 ./target/debug/kale &
node testler/e2e/diller.js /tmp/k        # 24 kontrol: EN/DE/ES sunucu hataları çevriliyor, hiçbir sayfa taşmıyor
KALE_DATA=/tmp/k/km PORT=8096 ./target/debug/kale &
node testler/e2e/mesajlar.js /tmp/k      # 18 kontrol: yazma, yanıtlama, rozet, canlı yenileme, silme yetkileri, şifreleme, sel koruması
KALE_DATA=/tmp/k/kz PORT=8097 ./target/debug/kale &
node testler/e2e/sizinti.js /tmp/k       # 25 kontrol: kod değişince kimse atılmaz, şifre sızdı düğmesi, kişiye özel engel, yetki sınırları
```

## 22 Kasım 2026: 9 ajanlı test
2 yönetici (Sonnet) ve 7 personel (Haiku) ajanı, "Test A.Ş." üzerinde aynı anda farklı alanları test etti.
Ham raporlar: `raporlar-2026-11-22/`. Sonuçlar ve düzeltmeler: `raporlar-2026-11-22/OZET.md`.
