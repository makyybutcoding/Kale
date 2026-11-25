# 25 Kasım 2026: ajanlı test özeti (yarıda bırakıldı)

Test, canlı sitenin birebir yerel kopyasında yapıldı (Vercel fonksiyonu + Vercel yönlendirme taklidi + test kapısı + Postgres).
30 alandan 15'i tamamlandı (01-10, 12, 14, 15 ve 13'ün ilk denemesi); kullanım sınırı yüzünden kalanlar durduruldu.

## Düzeltildi (PR #9)
- **[Yüksek] Davet anahtarı sunucuya gidiyordu:** kapıya yönlendirme dönüş adresini `?r=` ile taşıyordu; `#davet=` anahtarı
  sorguya girip sunucuya ulaşıyordu. Artık `#r=` (ajan 06).
- **[Orta] Başka siteye yönlendirme:** `kilit.html?r=/\t/ornek.com` dış siteye götürüyordu. Dönüş adresi artık tam çözülüp
  kaynağı karşılaştırılıyor (ajan 01).

## Açık (doğrulanıp düzeltilecek)
- [Yüksek] Toplantı saati saat dilimi olmadan saklanıyor; farklı saat diliminde "geçmiş/yaklaşan" ayrımı kayıyor (08).
- [Orta] Toplantı tarihinde yıl görünmüyor (08).
- [Orta] Şirket adında Unicode normalizasyonu yok: "Şölen" NFC/NFD iki ayrı şirket olabiliyor (03).
- [Orta] Veri kategorileri birleşmiyor ("İK" / "ik"); aramada ı ile i ayrılmıyor (09).
- [Orta] Bozuk anahtarlı davet bağlantısı doğrulanmadan kaydediliyor (06); giriş sayfası açıkken gelen davet bağlantısı işlenmiyor (05).
- [Orta] Aynı adlı oturumlar yönetici listesinde ayırt edilemiyor (05).
- [Düşük] İlk yanlış denemede kalan hak yazmıyor (04, 05); başlık 140 karakterde sessizce kesiliyor (07);
  bazı hata yanıtları ham teknik metin ve tutarsız biçimde (14); kayıtta ad uzunluk hatası 2. adımda çıkıyor (03).

## Bilinen sınırlar (e-postayla giriş gelince çözülecek)
- Şirket adını bilen biri 4 yanlış denemeyle hesabı kilitleyebilir (04).
- Personel yeniden girince kendi eski mesajını silemiyor (12).

## Sağlam çıkanlar
- Şirketler arası izolasyon: 13 çapraz istek, hepsi 404 (15).
- API yetkileri ve girdi doğrulama: 83 istek, hiç 500 yok (14).
- Mesaj yetkileri, sel koruması (12). XSS: yönetici alanlarında çalışmadı; CSP sıkı (10).
- Uçtan uca şifreleme: 296 istekte düz metin yok (06). Kapı: parolasız API kapalı, çerez hilesi işe yaramıyor (01, 02).

## Yarım kalanlar
11, 13 (roller), 16-30: mesajlar, şifre sızdı, engelleme, oturumlar, ayarlar, diller, mobil, erişilebilirlik,
tanıtım, koyu tema, performans, uç durumlar, kullanıcı senaryosu. Rehber: `AJAN-REHBERI.md`.
