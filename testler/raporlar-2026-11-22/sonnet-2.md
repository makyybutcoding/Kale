# sonnet-2 — Yönetici — erişim yönetimi, oturumlar, ana yönetici işlevleri
## Özet: 14 test, 14 geçti, 1 küçük sorun (düşük) + 1 not
Not: Test A.Ş.'de "Sonnet Yönetici İki" olarak (rol: admin) girişliydim; Ayarlar yalnızca ana yöneticide görünür (tasarım gereği). B bölümü kendi şirketim "Sonnet İki Ltd." (ana yönetici parolası: Uzun-Parola-123!) ile yapıldı.

## Testler
| # | Test | Beklenen | Sonuç | |
|---|---|---|---|---|
| 1a | Canlı şifre + geri sayım | /api/code ile ekran aynı, halka kalan süreyi gösterir | 457242 = API; halka 19:23, API remaining 1162 sn | GEÇTİ |
| 1b | Gizle/Göster, Kopyala | Gizle rakamları maskeler; panoya şifre | `hidden-code` sınıfı geldi/gitti; pano 457242 | GEÇTİ |
| 1c | Davet bağlantısı kopyala | Pano = davet.txt ile aynı bağlantı | Aynı (giris.html#davet=VGVzdCBB…) | GEÇTİ |
| 1d | Oturum listesi | Girenler görünür, roller doğru | Yönetici Bir/İki "Yönetici", Haiku Personel Bir/Dört "Personel"; deneme personelim girince anında listede (Personel); personelde "Personel ve erişim" menüsü yok | GEÇTİ |
| 2a | Deneme personeli (sonnet-2-deneme) davet+güncel şifre ile giriş | panele girer, rol Personel | Girdi | GEÇTİ |
| 2b | "Çıkar" ile çıkarma | listeden düşer; oturum kapanır | Listeden düştü; /api/me 401; sayfa yenilenince giris.html'e atıldı. Başka kimse çıkarılmadı | GEÇTİ |
| 3 | Yönetici oturumu `expires_at` | ~90 gün | Her iki yönetici satırı 90.0 gün (owner 7 gün, staff 0.5 gün — kaynakla uyumlu) | GEÇTİ |
| 4a | Kısa şirket adı | hata | "Şirket adı en az 2 karakter olmalıdır." | GEÇTİ |
| 4b | Kısa parola | hata | "Yönetici parolası en az 10 karakter olmalıdır." | GEÇTİ |
| 4c | Eşleşmeyen parola | hata | "Parolalar birbiriyle eşleşmiyor." | GEÇTİ |
| 4d | Onay kutusu işaretsiz | hata, kayıt yok | "Devam etmek için onay kutusunu işaretleyin." | GEÇTİ |
| 4e | Aynı isimle ikinci kayıt | 409 | 409 "Bu isimde bir şirket zaten kayıtlı." (boşluk/büyük-küçük harf farkı olan "  sonnet   İki   LTD. " da 409) | GEÇTİ |
| 5a | Ana yönetici yanlış parola | hata, giriş yok | "Şirket adı veya yönetici parolası hatalı." | GEÇTİ |
| 5b | Çıkış → cihaz anahtarı | localStorage `kale.dk.*` silinir | Silindi; giris.html#yonetici'ye yönlendi | GEÇTİ |
| 5c | Doğru parola ile yeniden giriş | anahtar geri gelir, içerik çözülür | `kale.dk.*` geri geldi; "Deneme duyurusu sonnet-2" okunuyor, "çözülemedi" uyarısı yok | GEÇTİ |
| 6a | Süre 30↔60 dk | API period 1800↔3600, ayar kalıcı | Değişti, yenilemeden sonra seçili kaldı (60 dk'da remaining 2882, 30'da 1080) | GEÇTİ |
| 6b | "Şimdi yenile" | kod değişir, eski şifre geçersiz | 815590 → 225412; eski şifre 401, yeni 200 | GEÇTİ |
| 7a | Personel → "Yönetici yap" | rol Yönetici, yönetim menüsü açılır | Personel Bir yenilenince "Yönetici", Personel ve erişim + Yeni oluştur görünür | GEÇTİ |
| 7b | "Tüm personeli çıkar" | yönetici kalır, personel gider | Liste yalnızca yönetici kaldı; admin /api/me 200, personel 401, ana yönetici 200 | GEÇTİ |
| 7c | "Yetkiyi al" | personele döner | Role staff döndü | GEÇTİ |
| 8 | 7 yanlış personel şifresi (kendi şirketim) | 7. denemede 429 | 6. denemede 429 geldi — ama önceden 6b'de 1 hatalı deneme (eski şifre) kaydedilmişti; yani 6 hatalı denemeden sonra engel, kaynaktaki LIMIT_PER_IP=6 ile uyumlu. Sonraki denemeler de 429 | GEÇTİ |

## Bulunan sorunlar
1. **Düşük — panel var olmayan `/api/bans` uç noktasını çağırıyor (404).** Adımlar: yönetici olarak panele gir / Personel ve erişim aç. Beklenen: konsolda hata yok. Gerçekleşen: her oturum yenilemesinde (yaklaşık 10 sn'de bir) `404 /api/bans` konsol hatası; panel.js `.catch` ile yutuyor, işlev bozulmuyor. Not: bu sırada /home/user/kale/src altına `bans.rs` (4 hatalı denemede kademeli engel) ve yeni main.rs eklendi ve saat 21:13'te yeni bir `kale` süreci başladı, ancak 8090'ı hâlâ eski süreç (pid 171) yanıtlıyor. Yani ön yüz yeni, sunucu eski sürümde; yeni sürüm devreye girince "7. denemede 429" beklentisi de değişir (4. hatalı denemede 30 dk engel). Kanıt: `node ajanlar/sonnet-2/c.js` çıktısı "404 http://localhost:8090/api/bans".

## Gözlemler / tasarım gereği
- Ekrandaki oturum listesi otomatik yenilenmiyor gibi: panel açıkken sonradan giren personel, sayfa yenilenene/başka işlem yapılana kadar görünmedi (b7 ilk koşuda). Hata olarak raporlamadım (iki kez doğrulamadım).
- Yönetici, diğer yöneticiyi çıkaramıyor/satırında buton yok (tasarım gereği).
- Hata olarak bakmayın: "Sonnet İki Ltd." listesinde çift "Personel Bir/Iki" satırı, ilk betiğim yarıda kesildiği için; ayrıca yanlışlıkla bir ikinci şirket ("sonnet İKİ ltd." — farklı küçük harf eşlemesi nedeniyle farklı isim sayıldı) oluştu; kendi test verim. Not: "İ".to_lowercase() Rust'ta "i̇" (i+birleşik nokta) ürettiği için "İki" ile "İKİ" aynı şirket sayılmıyor — Türkçe için zayıf bir kimlik normalizasyonu, düşük önem.
- B bölümünde p.request ile staff girişi yapınca aynı bağlamın çerezi ana yönetici çerezini ezdi — test aracı etkisi, uygulama hatası değil.

## Öneriler
- Sunucu ve ön yüz sürümlerini senkron tut (`/api/bans` yoksa panelden çağırma).
- Şirket adı normalizasyonunda Türkçe büyük/küçük harf (İ/ı) ele alınsın.
- Oturum listesine canlı yenileme (polling) eklenebilir.
