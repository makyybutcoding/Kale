// Test kapısı: parola girilmemişse sayfa açılmadan kapı sayfasına (kilit.html) geçilir.
// Bu yalnızca yönlendirmedir; asıl denetim sunucudadır (parolasız hiçbir API isteği kabul edilmez).
(function () {
  if (/(^|;\s*)kale_test_ok=1(;|$)/.test(document.cookie)) return;
  // Dönüş adresi "#" kısmında taşınır: davet bağlantısının anahtarı (#davet=...) sunucuya HİÇ gitmesin.
  var dondur = location.pathname + location.search + location.hash;
  location.replace(new URL("kilit.html#r=" + encodeURIComponent(dondur), location.href).href);
})();
