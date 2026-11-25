# Ajan 10: XSS ve HTML enjeksiyonu

## Özet
Kendi şirketimde (A10 öneki) şirket adı ve yönetici tarafı içerikleri (duyuru, toplantı, veri) XSS yükleriyle denendi. Yönetici tarafında gözlenen tüm alanlarda yükler HTML olarak çalışmadı, düz metin olarak göründü; `window.__x` tanımlanmadı, dialog ve sayfa JS hatası oluşmadı. Test tamamlanamadı: personel tarafı, mesajlar ve yanıtlar test edilemedi, ayrıca test kapısı "Çok fazla deneme" kilidine takıldığı için (yaklaşık 16:10'dan itibaren, rapor yazılırken hâlâ kilitli) P2-P7 yüklerinin içerik sonuçları doğrulanamadı.

## Bulunan hatalar
### [Düşük] Kayıtta şirket adı varlığı sızdırılıyor
- Adımlar: 1. `/kayit.html` aç. 2. Zaten var olan bir şirket adını (ör. `A10 "><b>kalın</b>`, önceki denemede kayıtlı) gir, parolaları doldur, Devam et.
- Beklenen: Ad alınamaz hatası ya da adı ifşa etmeyen genel bir yanıt.
- Olan: "Bu isimde bir şirket zaten kayıtlı." mesajı çıkıyor; kayıt varlığı herkese açık biçimde doğrulanabiliyor.
- Kanıt: `/home/user/kale/testler/raporlar-2026-11-25/` dışında, `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-10/P4-kayit-sonuc.png` (hata mesajı ekranda görünüyor).

## Çalışan şeyler
- Şirket adı (kayıt ve panel): `<script>window.__x=1</script>` adıyla kayıt açıldı; panelde `#company-name` içeriği HTML'de `A10 &lt;script&gt;window.__x=1&lt;/script&gt; r2` olarak kaçışlanmış, `window.__x` tanımlanmadı, dialog çıkmadı.
- Duyuru (yönetici, P1 yükü `<script>window.__x=1</script>`, başlık ve metin): liste ekranında düz metin olarak göründü (`escapedInHtml: true`, `scriptEl: false`), dialog ve sayfa hatası yok.
- Toplantı (P1, başlık, yer, gündem alanları): liste ekranında düz metin olarak göründü; tarih/saat alanları geçerli değerle dolduruldu, kayıt oluştu.
- Veri (P1, başlık, kategori, metin): düz metin olarak göründü, script öğesi oluşmadı.
- Duyuru ve toplantı kayıtlarında (`#reader`) ilk öğe açıldığında da aynı sonuç (script yok, `__x` yok).
- Yanıt başlığı (`response`) incelemesi: sayfa belgesi yanıtında aşağıdaki Content-Security-Policy gözlendi (curl ile `/kayit.html`):
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`
  `script-src 'self'` satır içi olay işleyicilerini (`onerror`, `onload`) ve satır içi scriptleri engeller; bu, enjeksiyon olsa bile çalışmayı önleyen ikinci savunma katmanı olarak görünüyor. `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` ve HSTS başlıkları da mevcut.

## Doğrulanamadı / yapılmadı
- Personel tarafı (ad soyad yükü `#s-name`, personel panelinde `#me-name` ve içerikler): kapı kilidi nedeniyle yapılamadı.
- Mesajlar (konuşma başlatma, yanıt): yapılmadı.
- P2-P7 yüklerinin içerik sonuçları: P2 duyurusu gönderildi (ekran görüntüsü `P2-duyuru.png`), ancak sonuç ölçümü yapılmadı. P3-P7 için içerik testi yapılmadı; bu yüklerle şirket kayıtları açıldı.
- `javascript:` bağlantısının tıklanabilir bağlantıya dönüşüp dönüşmediği ve `{{7*7}}` şablon ifadesinin hesaplanıp hesaplanmadığı ayrıca ölçülmedi; ilk görünümde ham metin olarak göründü.
- RTL ve uzun Unicode yükü (P7) yalnızca kayıtta kullanıldı; panelde görünümü ölçülmedi.

## Test sırasında notlar (ajanın kendi hataları)
- Test betiğindeki bir hata (`pl[1]`) yüzünden P1 şirketinde başlığı `s` olan birkaç test kaydı oluştu. Bu kayıtlar yalnızca kendi test şirketimde; üretim verisi etkilenmedi.
- Test kapısı, çok sayıda yeni tarayıcı bağlamı açılması ve kapı parolasının tekrar tekrar girilmesi sonucu "Çok fazla deneme" kilidine girdi. Kilit en az ~20 dakika sürdü ve rapor yazılırken hâlâ açık. Bu, kapının kaba kuvvet korumasının doğru çalıştığını gösteriyor; ama test ajanları için kapı oturumunun bağlam başına yeniden alınması testin süresini ve kilit riskini artırıyor.

## Öneriler (hata olmayan iyileştirmeler)
- Kayıt ekranında "zaten kayıtlı" yerine, varlığı ifşa etmeyen genel bir mesaj kullanılması (ya da ad benzersizliğinin kayıt sonrası doğrulanması).
- Test kapısı oturum çerezinin, test ortamında tekrar kullanılabilir olması (ajanlar için ayrı, sınırlı bir test anahtarı) — kilidin tek bir testin hatasıyla tüm ajanları bloke etmesini önler.
- Personel adı ve mesaj alanları için de aynı HTML kaçış denetimi doğrulanmalı; bu testte henüz ölçülmedi.
