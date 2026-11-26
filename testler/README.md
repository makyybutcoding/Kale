# Testler

## Birim testleri
`cargo test`: C++ şifre motoru (RFC 4231 / RFC 6238 test vektörleri), kademeli engel kuralları, Türkçe ad eşleştirme, Supabase adres dönüşümü. `KALE_TEST_DATABASE_URL` verilirse veritabanı testleri de (eşzamanlı denemeler dahil) çalışır.

## Uçtan uca (Playwright, gerçek sunucu, gerçek Postgres)
Hepsi tek komutla: her takım için ayrı, temiz bir veritabanı açar, sunucuları başlatır, sırayla çalıştırır.

```bash
docker run -d --name kpg -p 5432:5432 -e POSTGRES_PASSWORD=kale postgres:16   # bir kez
PGURL=postgres://postgres:kale@127.0.0.1:5432 testler/hepsi.sh /tmp/k        # tek başına sunucu
MOD=vercel testler/hepsi.sh /tmp/k                                             # aynı testler Vercel fonksiyonu üzerinden
```

| Takım | Kontrol | Ne doğrular |
|---|---|---|
| `roller.js` | 15 | yönetici atama, yetki sınırları, çıkarma |
| `engel.js` | 24 | 30dk→1sa→3sa→1gün→1hafta→kalıcı, hesap bazlı |
| `duzeltmeler.js` | 18 | 22 Kasım testinde bulunan hataların düzeltmeleri |
| `kart-ve-arama.js` | 13 | uzun kategori etiketi taşması, kategorisiz kayıt araması |
| `diller.js` | 24 | EN/DE/ES sunucu hataları çevriliyor, hiçbir sayfa taşmıyor |
| `mesajlar.js` | 18 | yazma, yanıtlama, rozet, canlı yenileme, silme yetkileri, şifreleme, sel koruması |
| `kapi.js` | 16 | test kapısı: parolasız sayfa ve API kapalı, işaret çerezi hilesi işe yaramaz, davet bağlantısına (#) geri dönüş, yavaşlatma |
| `uygulama.js` | 6 | masaüstü uygulamasında (eski 0.1.0 dahil) "İndir" bağlantıları gizli, tarayıcıda görünür |
| `sizinti.js` | 24 | kod değişince kimse atılmaz, şifre sızdı düğmesi, kişiye özel engel, yetki sınırları |

`MOD=vercel`, `testler/vercel-taklit.js` ile Vercel'in yönlendirmesini ve başlıklarını yerelde taklit eder;
istekler gerçek Vercel fonksiyonuna (`api/kale.rs`) gider.

## 22 Kasım 2026: 9 ajanlı test
2 yönetici (Sonnet) ve 7 personel (Haiku) ajanı, "Test A.Ş." üzerinde aynı anda farklı alanları test etti.
Ham raporlar: `raporlar-2026-11-22/`. Sonuçlar ve düzeltmeler: `raporlar-2026-11-22/OZET.md`.
