# Kale — şirket içi, uçtan uca şifreli iletişim

**Ücretsiz ve açık kaynak (MIT).** Şirket sahibi ücretsiz bir şirket hesabı açar; duyurular, toplantılar,
şirket verileri ve mesajlar ayrı panellerden personele iletilir. **İçerik tarayıcıda şifrelenir, sunucu
okuyamaz.** Personel, 30 veya 60 dakikada bir yenilenen 6 haneli şirket şifresiyle girer:

```
Şirket adı:     Claude
Şirket şifresi: 187018
```

## Mimari

| Katman | Dil | Görev |
|---|---|---|
| `cpp/otp.cpp` | **C++17** | SHA-256, HMAC-SHA256, dönen 6 haneli kod (TOTP, RFC 6238), sabit zamanlı doğrulama. Harici bağımlılık yok. |
| `src/` | **Rust** (axum + sqlx/Postgres) | API, oturumlar, kaba kuvvet sınırlaması. C++ motoruna FFI ile bağlanır (`build.rs` → `cc`). `src/lib.rs` ortak kod, `src/main.rs` tek başına sunucu. |
| `api/kale.rs` | **Rust** | Aynı API'nin Vercel sunucusuz fonksiyonu (`vercel.json` ile `/api/*` buraya yönlenir). |
| Veritabanı | Postgres | Supabase ya da herhangi bir Postgres. Şema ilk açılışta kendiliğinden kurulur. |
| `web/` | **HTML** / CSS / JS | Tanıtım sitesi, kayıt, giriş ve panel. Web Crypto ile uçtan uca şifreleme. |

### Veriler neden bize ulaşmıyor?

1. Yönetici parolası tarayıcıda PBKDF2-SHA256 (600.000 tur) ile 64 bayta türetilir:
   ilk yarısı sunucuya giden **giriş anahtarı** (sunucuda ayrıca argon2 ile hash'lenir),
   ikinci yarısı **asla gönderilmeyen** anahtar şifreleme anahtarıdır (KEK).
2. Şirketin 256 bitlik **veri anahtarı** tarayıcıda üretilir; sunucuya sadece KEK ile
   sarılmış hâli gider.
3. Her duyuru / toplantı / kayıt bu anahtarla **AES-256-GCM** ile şifrelenir.
4. Personel anahtarı **davet bağlantısının `#` kısmından** alır. Tarayıcılar `#` sonrasını
   HTTP isteğine eklemez — anahtar sunucuya hiç ulaşmaz. Bağlantı her cihazda bir kez açılır;
   sonrasında günlük giriş yalnızca şirket adı + 6 haneli şifredir.

Sunucunun gördüğü tek şey: şirket adı, plan, personelin girdiği görünen ad ve şifreli veri.
Sayfa hiçbir üçüncü tarafa (font, CDN, analitik) istek atmaz; sıkı bir CSP ile sunulur.

## Çalıştırma

Gereken: Rust (1.80+), bir C++17 derleyicisi (g++ / clang++ / MSVC) ve bir Postgres
(yerelde Docker ile: `docker run -d -p 5432:5432 -e POSTGRES_PASSWORD=kale postgres:16`).

```bash
cd kale
DATABASE_URL=postgres://postgres:kale@localhost:5432/postgres cargo run --release
# → http://localhost:8080
```

Testler: `cargo test` (C++ motoru RFC 4231 ve RFC 6238 test vektörleriyle doğrulanır);
hepsi için `testler/hepsi.sh` (bkz. `testler/README.md`).

Ortam değişkenleri:

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `PORT` | `8080` | Dinlenecek port |
| `DATABASE_URL` | — | Postgres adresi (Supabase'de "Session pooler" adresi). `POSTGRES_URL` de okunur |
| `KALE_SERVER_KEY` | — | İsteğe bağlı, 64 hex. Verilmezse veritabanında üretilip saklanır |
| `KALE_WEB` | `web` | Statik dosyalar |
| `KALE_SECURE` | — | `1` ise çerez `Secure` olarak işaretlenir (HTTPS'te açın; Vercel'de kendiliğinden) |

> Web Crypto yalnızca güvenli bağlamda çalışır: `localhost` veya **HTTPS**. Canlıda mutlaka
> HTTPS arkasında (ör. Caddy / nginx) çalıştırın.

## Mesajlar

Panelde **Mesajlar** bölümü: herkes (personel ve yöneticiler) şirkete mesaj yazabilir ve her mesaja yanıt
verebilir; yanıtlar konuşma olarak toplanır. Mesajlar uçtan uca şifrelidir (sunucu yalnızca kimin ne zaman
yazdığını bilir). Kişi kendi mesajını, yöneticiler her mesajı silebilir; konuşmanın ilk mesajı silinirse yanıtları
da silinir. Okunmamış mesaj rozeti, açıkken 6 saniyede bir yenileme ve oturum başına dakikada 20 mesaj sınırı var.

Kişiye özel mesaj bilinçli olarak yok: personel kimliği şu an yalnızca yazılan ada dayandığı için başkası aynı adı
yazıp özel mesajları okuyabilirdi. Mail ile giriş (gerçek hesaplar) gelince eklenecek.

## Şifre sızarsa / kişiyi engelleme
- Şirket şifresi 30 veya 60 dakikada bir kendiliğinden değişir; **giriş yapmış kimse atılmaz**
  (personel oturumu 12 saat, yöneticiler kullandıkça açık kalır).
- **Şifre sızdı** düğmesi (Personel ve erişim, Ayarlar): şifreyi anında değiştirir ve herkesi çıkarır.
  Ana yönetici basarsa diğer yöneticiler de çıkar; yönetici basarsa yalnızca personel çıkar. Basan kişi içeride kalır.
- Her kişinin yanında **Çıkar** ve **Engelle**. Engel: 1 saat, 1 gün, 1 hafta veya kalıcı; hesaba (şirket + ad) konur,
  aynı adla açık tüm oturumlar kapanır. "Şirket şifresini de değiştir" seçiliyse kişi başka bir adla da geri giremez.
  Engeller "Engellenen hesaplar"dan kaldırılır.

## Yayına alma
- **Ücretsiz, kartsız:** Vercel + Supabase → `dagitim/VERCEL.md`
- **Aylık ~5 $, terminalsiz:** Railway → `dagitim/RAILWAY.md`
- **Kendi sunucunuz / Oracle:** `dagitim/ORACLE.md` (tek komut, Postgres dahil)

Eski SQLite sürümü `yedek/sqlite-surumu` dalında saklanıyor.

## Roller

| Rol | Nasıl olunur | Yapabilecekleri | Oturum |
|---|---|---|---|
| **Ana yönetici** | Şirketi açan; şirket adı + yönetici parolasıyla girer | Her şey: içerik, şifre, ayarlar, yönetici atama | 7 gün |
| **Yönetici** | Ana yönetici, kanaldaki bir personeli "Yönetici yap" ile yükseltir | Duyuru/toplantı/veri ekleme ve silme, şirket şifresini görme, personeli çıkarma | Kullandıkça uzar (90 gün hareketsizlikte kapanır); şifre değişse ve "tüm personeli çıkar" denilse de açık kalır |
| **Personel** | Şirket adı + 6 haneli şifre | Okuma | 12 saat |

Yöneticilik yetkisi kişinin adına değil, **o cihazdaki oturumuna** verilir; şifreyi duyan başka biri aynı adla girip yönetici olamaz. Yönetici çıkış yaparsa ya da çerezlerini silerse tekrar personel olarak girer ve yeniden atanması gerekir.

## Kaba kuvvet koruması

Bir **hesaba** (personelde: şirket + kişinin adı; yönetici girişinde: şirket) **4 kez** yanlış şifre girilirse
o hesap engellenir; her tekrarda süre uzar:
**30 dakika → 1 saat → 3 saat → 1 gün → 1 hafta → kalıcı.**
Son iki denemede kalan hak gösterilir. Başarılı giriş sayacı sıfırlar (ceza seviyesi korunur); 24 saat hatasız geçerse
sayaç da sıfırlanır. Engeller veritabanında tutulur (sunucu yeniden başlasa da sürer). Engel cihaza/IP'ye değil
hesaba konduğu için aynı ofisteki diğer kişiler etkilenmez. Başkası bir hesabı bilerek kilitleyebileceği için her
yönetici *Personel ve erişim* ekranından engeli kaldırabilir (ana yönetici girişi engeli dahil). Farklı adlarla art
arda denemelere karşı şirket başına 5 dakikada en fazla 40 hatalı deneme sınırı da vardır.

## Diller

Türkçe, English, Deutsch, Español. Dil tarayıcıdan seçilir (Türkçe tarayıcı → Türkçe, diğerleri → desteklenen
dil ya da İngilizce); her sayfadaki dil seçicisiyle değiştirilebilir ve hatırlanır.

- Sayfalar ve kod **Türkçe** yazılır; `web/assets/i18n.js` ekranda beliren her Türkçe metni (sonradan eklenenler,
  pencereler, bildirimler, sunucu hata mesajları dahil) seçili dile çevirir. Tarih ve saatler de o dilde biçimlenir.
- Sözlük: `araclar/sozluk.py` (dört dil yan yana) → `python3 araclar/sozluk.py` ile `web/assets/i18n/*.json` üretilir.
- `{n}` gibi değişken parçalı metinler kalıp olarak eşlenir (ör. `"{n} kişi okudu"`).
- **Kullanıcının yazdığı içerik** (duyuru metni, kişi ve şirket adı) `translate="no"` ile işaretlidir, asla çevrilmez.
- Yeni bir metin eklediğinizde sözlüğe de ekleyin; eksik kalan metin Türkçe görünür. `testler/e2e/diller.js` ve
  sitenin her dilde gezilip Türkçe kalan metin aranması bu açığı yakalamak içindir.

## Sayfalar

- `/` — tanıtım sitesi (nasıl çalışır, özellikler, güvenlik, ücretsiz, SSS)
- `/kayit.html` — şirket hesabı açma (2 adım: şirket + parola → plan + kod sıklığı)
- `/giris.html` — personel girişi (şirket adı + 6 haneli şifre) ve yönetici girişi
- `/panel.html` — panel: genel bakış, duyurular, toplantılar, şirket verileri;
  yöneticiye ek olarak canlı şirket şifresi, davet bağlantısı, personel oturumları ve ayarlar

## Henüz yapılmayanlar

- Dosya / ek yükleme, e-posta bildirimi, mobil uygulama.

## Lisans

[MIT](LICENSE) — özgürce kullanın, değiştirin, dağıtın; kendi sunucunuzda çalıştırın. Yazı tipleri SIL Open Font
License 1.1 ile gelir. Katkılar (hata bildirimi, çeviri, kod) memnuniyetle karşılanır.

## Test sürümü (sunucusuz)

`demo/build.sh <klasör>` sitenin tarayıcıda çalışan bir kopyasını üretir. API, `demo/demo-mock.js`
ile tarayıcı içinde taklit edilir; veriler yalnızca o tarayıcının localStorage'ında kalır.
Açılış sayfası `rehber.html`'dir. Bu dosyalar gerçek sürüme dahil değildir.
