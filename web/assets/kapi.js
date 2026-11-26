// Test kapısı: parola girilmemişse sayfa açılmadan kapı sayfasına (kilit.html) geçilir.
// Bu yalnızca yönlendirmedir; asıl denetim sunucudadır (parolasız hiçbir API isteği kabul edilmez).
(function () {
  // Masaüstü uygulamasını tanı: yeni sürümler siteyi "?uygulama=1" ile açar; eski sürümler (0.1.0)
  // açılış ekranından geldiği için tarayıcı kaynağı "http://tauri.localhost" (Windows) ya da
  // "tauri://localhost" olarak bildirir. Bu, uygulamanın kendi hafızasına yazılır (tarayıcılar
  // etkilenmez) ve uygulamadayken "İndir" bağlantıları gizlenir.
  try {
    var ref = document.referrer || "";
    if (/[?&]uygulama=1(&|$)/.test(location.search) || /^(https?:\/\/tauri\.localhost|tauri:\/\/localhost)(\/|$)/.test(ref)) {
      localStorage.setItem("kale.uygulama", "1");
    }
    if (localStorage.getItem("kale.uygulama") === "1") document.documentElement.classList.add("uygulama");
  } catch (e) { /* depolama kapalı */ }
  if (/(^|;\s*)kale_test_ok=1(;|$)/.test(document.cookie)) return;
  // Dönüş adresi "#" kısmında taşınır: davet bağlantısının anahtarı (#davet=...) sunucuya HİÇ gitmesin.
  var dondur = location.pathname + location.search + location.hash;
  location.replace(new URL("kilit.html#r=" + encodeURIComponent(dondur), location.href).href);
})();
