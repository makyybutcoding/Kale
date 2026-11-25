# Ajan 13: Roller (Yönetici yap / Yetkiyi al)
## Özet
Test TAMAMLANAMADI. Şirket hesabı (A13 Test Holding) açıldı ve ana yönetici paneli doğrulandı; ancak test kapısı 429 (çok fazla deneme) verdiği için personel (Ayşe, Mehmet) girişi, yönetici yetkisi ve API yetki testleri yapılamadı.

## Bulunan hatalar
### [Düşük] Test kapısı hız sınırı, test ajanı için yetersiz
- Adımlar: 1. Kapıya art arda (her tarayıcı bağlamında) parola girildi. 2. /api/test-kapisi 429 döndü.
- Beklenen: Geçerli parolayla giriş her zaman kabul edilmeli ya da sınır IP başına daha geniş olmalı.
- Olan: "Çok fazla deneme. Birkaç dakika sonra tekrar deneyin." (HTTP 429). Her yeni tarayıcı bağlamı kapıdan yeniden geçtiği için hızla tükendi.
- Kanıt: HTTP 429 http://localhost:8600/api/test-kapisi

## Çalışan şeyler
- Kayıt akışı (kayit.html, 2 adım) tamamlandı; ana yönetici paneli açıldı (genel, duyuru, toplantı, veri, mesaj, erisim, ayarlar; Yeni oluştur; şirket şifresi 6 hane, 30 dk'da bir değişiyor).
- Yönetici girişi (giris.html Yönetici sekmesi) çalıştı.
- Erişim sayfasında "Yönetici ata" bilgisi, davet bağlantısı ve aktif oturumlar görünüyor.
- Personel girişi, doğru güncel şirket şifresiyle çalıştı (Ayşe, panele yönlendirildi).

## Öneriler (hata olmayan iyileştirmeler)
- Personel giriş formunda gönder düğmesi, alanlar dolana kadar disabled kalıyor; bu bir durum göstergesi olarak yeterli.
- Test kapısı için test ajanlarına ayrı bir hız sınırı istisnası düşünülebilir.

## Tamamlanmayan adımlar
- Ayşe'nin "Yönetici yap" ile yetkilendirilmesi ve yönetici yetkilerinin (menü, şifre, Yeni oluştur, Ayarlar, içerik ekleme/silme) doğrulanması.
- Mehmet'in çıkarılması/engellenmesi, yönetici tarafından ana yönetici veya başka yöneticinin çıkarılması/engellenmesi.
- Ayarlar'da yenileme sıklığı (PUT /api/settings).
- "Yetkiyi al" ve personel tarafında 403 kontrolleri.
