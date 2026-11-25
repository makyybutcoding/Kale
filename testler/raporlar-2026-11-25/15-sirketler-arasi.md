# Ajan 15: Şirketler arası izolasyon (IDOR)

## Özet
Beta şirketinde duyuru, mesaj, iki personel oturumu ve bir engel oluşturuldu; bu kaynakların id'leri Beta yöneticisinin /api/items, /api/messages, /api/sessions ve /api/bans yanıtlarından alındı. Alfa yöneticisinin oturumuyla 13 çapraz şirket isteği (duyuru sil/onayla, mesaj sil/yanıtla, oturum kick/promote/demote/ban, engel kaldır) gönderildi. Hepsi 404 döndü, Beta verisi değişmedi ve Alfa listelerinde Beta'ya ait hiçbir kayıt görünmedi. Çapraz şirket erişim açığı bulunamadı.

## Bulunan hatalar
Bu testte hata bulunmadı.

## Test ayrıntıları
- Ortam: http://localhost:8600, X-Forwarded-For: 10.0.0.15, şirket adları "A15 Beta" ve "A15 Alfa".
- Beta kaynakları (önce): duyuru id 24, mesaj id 4 (kök mesaj), personel oturumları 8fdf9093c4146a7f ve 7ab26ffb363b7036, engel id 21 (Veli Engel15, 30 dk). Kanıt: `scratchpad/haiku/ajan-15/beta-api.json`.
- Alfa yöneticisi, Beta id'lerine karşı:

| İstek | Yanıt |
|---|---|
| DELETE /api/items/24 | 404 "İçerik bulunamadı." |
| POST /api/items/24/ack | 404 "İçerik bulunamadı." |
| DELETE /api/messages/4 | 404 "Mesaj bulunamadı." |
| POST /api/messages (parent_id=4) | 404 "Yanıtlanan mesaj bulunamadı." |
| DELETE / POST promote / POST demote / POST ban, her iki oturum için (8 istek) | 404 "Oturum bulunamadı." |
| DELETE /api/bans/21 | 404 "Engel bulunamadı." |

- Kontrol: Alfa yöneticisi kendi mesajına (id 47) yanıt verdiğinde 200 {"ok":true} döndü, yani istek biçimi doğru. Var olmayan id (DELETE /api/items/999999) da 404 döndü.
- Beta doğrulaması: Beta yöneticisi yeniden girip dört listeyi çekti; kayıtlar öncekiyle aynı (zaman alanları ve şifreli içerik hariç).
- Alfa listeleri (/api/items, /api/messages, /api/sessions, /api/bans): Beta id'leri ya da Beta personel/engel adları içermiyor.

Kanıt dosyaları (scratchpad/haiku/ajan-15/):
- `alfa-results.json` (çapraz istek sonuçları ve Alfa listeleri)
- `beta-api.json` (testten önceki Beta listeleri)
- `beta-panel.png`, `beta-mesaj.png`

## Çalışan şeyler
- Çapraz şirket kaynaklarına yönelik tüm istekler (duyuru, mesaj, oturum, engel; silme, onaylama, yanıtlama, yetki değiştirme, engelleme, engel kaldırma) 404 ile reddedildi.
- Beta'nın verisi testten sonra değişmedi.
- Alfa'nın listelerinde Beta verisi görünmedi.
- 4 yanlış personel şifresi sonrası engel oluştu ("Bu hesap 30 dakika süreyle engellendi.") ve engel Beta yöneticisinin listesinde göründü.
- Yanlış şifre uyarısı kalan deneme sayısını gösteriyor ("2 deneme hakkınız kaldı" gibi).

## Öneriler (hata olmayan iyileştirmeler)
- Yanıt metinleri kaynağa göre farklı ("İçerik bulunamadı." / "Mesaj bulunamadı." / "Oturum bulunamadı."). Mevcut olmayan ve başka şirkete ait id'ler için aynı metin ve kod dönüyor mu, tüm uçlarda ayrıca doğrulanmadı; yalnızca /api/items için karşılaştırma yapıldı.
- Personel 6. hanede şifre otomatik gönderiliyor ve "Kanala gir" düğmesi o sırada devre dışı kalıyor; betik ve kullanıcı için bu geçici durum belirgin değil (kozmetik).
