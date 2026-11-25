# 9 ajanlı test: özet (22 Kasım 2026)

| Testçi | Rol | Alan | Sonuç |
|---|---|---|---|
| sonnet-1 | Yönetici | İçerik, uç durumlar, şifreleme, yetki sınırları | 3 sorun bulundu |
| sonnet-2 | Yönetici (+ kendi şirketinde ana yönetici) | Erişim, kayıt, ayarlar, atama, kaba kuvvet | Hepsi geçti; 1 hata (Türkçe İ) |
| haiku-1 | Personel | Giriş akışı | 17/17; 1 küçük sorun |
| haiku-2 | Personel | Duyuru ve toplantı okuma, tema | 2 sorun |
| haiku-3 | Personel | Şirket verileri, arama | 13/16; 3 sorun |
| haiku-4 | Personel | Güvenlik: yetki, çerez, başlıklar, XSS | 18/18, kritik sorun yok |
| haiku-5 | Personel | Anahtarsız cihaz, uçtan uca şifreleme | 11/11; 3 küçük sorun |
| haiku-6 | Personel | Telefon arayüzü | 14/17; 5 sorun |
| haiku-7 | Personel | Oturum, tanıtım sitesi, erişilebilirlik | 20/21; 1 hata (Türkçe İ) |

## Güvenlik: sorun yok
Personel hiçbir yönetici ucunu kullanamadı (hepsi 403); yönetici ayarlara/atamaya erişemedi; çerez HttpOnly +
SameSite=Strict; CSP ve diğer güvenlik başlıkları var; XSS denemeleri düz metin; veritabanında içerik ve parola
düz metin değil; davet anahtarı hiçbir isteğe karışmıyor; sayfa dışarıya istek atmıyor.

## Bulunan ve düzeltilen sorunlar
| Önem | Sorun | Bulan |
|---|---|---|
| Yüksek | Boşluksuz uzun metin sayfayı yana taşırıyordu; telefonda alt menüye dokunulamıyordu | sonnet-1, haiku-3, haiku-5, haiku-6 |
| Yüksek | Gelecek toplantılar "Geçmiş toplantılar" altında da çıkıyordu | sonnet-1, haiku-2 |
| Orta | Türkçe "İ": "SONNET İKİ" ile "Sonnet İki" ayrı şirket; okundu sayısı bölünüyordu; engel atlatılabiliyordu | sonnet-2, haiku-7 |
| Orta | Soluk yazı kontrastı iki temada da 4,5:1'in altındaydı | haiku-2 |
| Orta | Telefonda tanıtım sayfasında menü yoktu | haiku-6 |
| Orta | Telefonda küçük dokunma alanları (40 px kapatma düğmesi vb.) | haiku-6 |
| Düşük | Aramada "IBAN" bulunmuyordu; "Genel" kategorisi aranamıyordu | sonnet-1, haiku-3 |
| Düşük | Yanlış davet anahtarı denenmeden kaydediliyordu | haiku-5 |
| Düşük | Okuma penceresinden silerken "Vazgeç" pencereyi de kapatıyordu | sonnet-1 |
| Düşük | Panel kendini yenilerken ekran güncellenmiyordu (düğmeye tıklandıktan sonra) | sonnet-2 |
| Düşük | Bildirimler üst üste birikiyordu; rozet simgeye biniyordu; hatırlanan şirket adında fazla boşluk; ?plan=yillik | haiku-1/5/6/7 |

## Bilinçli tercihler / sonraya kalanlar
- Okundu bilgisi kişinin adına bağlı (aynı adı kullanan iki kişi aynı sayılır). Mail ile giriş gelince hesaba bağlanacak.
- Oturum çerezinde `Secure`, canlıda `KALE_SECURE=1` ile açılmalı (HTTPS).
- Yetkisiz `POST /api/items` isteğinde gövde hatalıysa 403 yerine 422 dönüyor (bilgi sızdırmıyor).
- Selamlama tarayıcının saatini kullanıyor.
