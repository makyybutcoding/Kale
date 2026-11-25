# Ajan 12: mesaj yetkileri ve API

## Özet
Şirket mesajlaşmasında yetki kontrolleri (personel, yönetici, çapraz şirket), kök-yanıt ilişkisi, girdi doğrulama ve dakikada 20 mesaj sınırı arayüz ve doğrudan API çağrılarıyla test edildi. Yetki, silme kaskadı, çapraz şirket ve hız sınırı beklenen şekilde çalışıyor. Tek davranış sorunu: yeniden girişten sonra personel kendi eski mesajlarını silemiyor (tasarım gereği olabilir, ayrıntı aşağıda).

Test şirketleri: "A12 Bir" (ana yönetici, personel Ali Yılmaz ve Veli Kaya) ve "A12 İki" (ana yönetici). Yönetici rolü testi yapılmadı; "Yönetici" rolündeki personel hesabı açılmadı.

## Bulunan hatalar
### [Orta] Yeniden girişten sonra personel kendi eski mesajlarını silemiyor
- Adımlar: 1. Ali oturum A ile mesaj yazar (API, 200, id 45). 2. Ali aynı kişi olarak yeni bir tarayıcı bağlamında yeniden giriş yapar (yeni oturum). 3. Yeni oturumla `DELETE /api/messages/45` gönderilir. 4. `GET /api/messages` ile mesajın `mine` alanına bakılır.
- Beklenen: Ali kendi mesajını (aynı kişi) silebilmeli ya da en azından arayüzde silme düğmesi görünmeli.
- Olan: `403 {"error":"Yalnızca kendi mesajınızı silebilirsiniz."}`. Mesajın `mine` değeri `false`. Kod, sahiplik kontrolünü oturum karmasıyla yapıyor (`src/lib.rs`, `delete_message`, `author_sess == s.hash`), yani her girişte yeni oturum olduğu için eski mesajlar "başkasının" sayılıyor. Yorumda "bu cihazdaki oturum" yazıyor, yani bu bilerek yapılmış olabilir; yine de personel için kendi mesajına erişimini kaybetmesi anlamına geliyor.
- Kanıt: betik `ajan-12/relogin.js` çıktısı: `yeni oturum eski mesajı siler: status 403`, `eski mesaj yeni oturumda mine = false`.

## Çalışan şeyler
- Personel, başkasının kök mesajını silemiyor: `DELETE` 403 (API-1). Arayüzde başkasının mesajında silme düğmesi yok (UI-2).
- Personel, yöneticinin mesajını silemiyor: 403 (API-32, API-33).
- Personel kendi kök mesajını ve kendi yanıtını silebiliyor: 200 (API-12, API-28, API-31). Arayüzden silme de çalışıyor (UI-4). Arayüzde kendi mesajında silme düğmesi görünüyor (UI-3).
- Yönetici (ana yönetici) herkesin kök mesajını ve yanıtını silebiliyor: 200 (API-15b, API-17, API-34).
- Kök silinince yanıtlar da siliniyor: API-14, API-16, API-16b; arayüzden silmede de aynı (UI-4).
- Yanıta yanıt reddediliyor: 400 "Yanıtlar konuşmanın ilk mesajına verilir." (API-3).
- Var olmayan parent_id: 404 (API-4).
- Geçersiz iv/ct: 400 (API-5 kısa iv, API-6 base64 olmayan iv, API-7 kısa ct, API-8 base64 olmayan ct, API-9 64 KB üstü ct, API-10 uzun iv).
- Çapraz şirket: A12 İki mesajını Bir personeli silemiyor ve yanıtlayamıyor (404, API-20, API-21). Bir yöneticisi ve İki yöneticisi de birbirlerinin mesajlarını silemiyor/yanıtlayamıyor (404, API-22, API-23, API-24).
- Silinmiş mesajı tekrar silme: 404 (API-26).
- Oturumsuz `GET /api/messages`: 401 (API-27).
- Dakikada 20 mesaj sınırı: ilk 20 istek 200, 21. ve 22. istek 429 (RATE-1, RATE-2). Sınır 60 sn pencere ile uyguluyor.
- Yönetici kendi mesajını silebiliyor (API-34).

Test sonuçları: 42 kontrol, 0 gerçek uyuşmazlık (UI-3 ilk betikte yanlış değerlendirildi; düğme sayısı 1 olarak doğru bulundu, bu geçer). Yeniden giriş testi ayrıca yapıldı. Ham sonuçlar: `/tmp/claude-0/-home-user/d2f3cb65-3e93-54ec-9d93-8af744d446ed/scratchpad/haiku/ajan-12/sonuclar-bolum1.json` ve `.../sonuclar-bolum2-all.json`.

## Öneriler (hata olmayan iyileştirmeler)
- Yeniden girişte kendi mesajlarını koruyabilmek için sahiplik kontrolünde oturum yerine kalıcı bir personel kimliği kullanılabilir (ya da bu sınırlama arayüzde açıkça belirtilebilir).
- Hız sınırı, `create_message` içinde parent kontrolünden önce sayılıyor. Yani var olmayan parent_id ile yapılan isteklerin de kotayı tükettiği kod okumasından anlaşılıyor. Bu davranış canlıda doğrulanmadı; kasıtlı değilse parent kontrolü sayımdan önce yapılabilir.
- Arayüzde kök silme onay metni ("Mesaj ve altındaki tüm yanıtlar herkes için silinir") doğru ve yeterli görünüyor; korunmasını öneririm.

## Doğrulanamadı
- "Yönetici" (admin) rolünün başkasının mesajını silmesi test edilmedi; yalnızca ana yönetici (owner) rolü test edildi.
- Kendi yanıtını arayüzden silme ayrı olarak test edilmedi (API ile test edildi).
