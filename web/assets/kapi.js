// Test kapısı: parola girilmemişse sayfa açılmadan kapı sayfasına (kilit.html) geçilir.
// Bu yalnızca yönlendirmedir; asıl denetim sunucudadır (parolasız hiçbir API isteği kabul edilmez).
(function () {
  // Masaüstü uygulaması siteyi "?uygulama=1" ile açar; bu, uygulamanın kendi hafızasına yazılır
  // (tarayıcılar etkilenmez) ve uygulamadayken "İndir" bağlantıları gizlenir.
  try {
    if (/[?&]uygulama=1(&|$)/.test(location.search)) localStorage.setItem("kale.uygulama", "1");
    if (localStorage.getItem("kale.uygulama") === "1") document.documentElement.classList.add("uygulama");
  } catch (e) { /* depolama kapalı */ }
  if (/(^|;\s*)kale_test_ok=1(;|$)/.test(document.cookie)) return;
  // Dönüş adresi "#" kısmında taşınır: davet bağlantısının anahtarı (#davet=...) sunucuya HİÇ gitmesin.
  var dondur = location.pathname + location.search + location.hash;
  location.replace(new URL("kilit.html#r=" + encodeURIComponent(dondur), location.href).href);
})();
