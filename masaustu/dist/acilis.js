// Açılış ekranı: Kale sunucusuna ulaşılabiliyorsa siteyi açar; ulaşılamıyorsa "tekrar dene" gösterir.
(function () {
  var hedef = decodeURIComponent(location.hash.slice(1)) || "https://kale-wine.vercel.app";
  if (!/^https:\/\/[^/]+$/.test(hedef)) hedef = "https://kale-wine.vercel.app";

  var en = !/^tr\b/i.test(navigator.language || "tr");
  var T = en
    ? { b: "Connecting…", h: "No internet connection, or Kale can't be reached.", t: "Try again", f: "End-to-end encrypted · Internal communication" }
    : { b: "Bağlanıyor…", h: "İnternet bağlantısı yok ya da Kale'ye ulaşılamıyor.", t: "Tekrar dene", f: "Uçtan uca şifreli · Şirket içi iletişim" };
  if (en) document.documentElement.lang = "en";
  var $ = function (id) { return document.getElementById(id); };
  $("metin").textContent = T.b; $("hata-metin").textContent = T.h; $("tekrar").textContent = T.t; $("foot").textContent = T.f;

  function dene() {
    $("durum").hidden = false; $("hata").hidden = true;
    var bitti = false;
    var zaman = setTimeout(function () { if (!bitti) { bitti = true; hata(); } }, 10000);
    fetch(hedef + "/favicon.svg?" + Date.now(), { mode: "no-cors", cache: "no-store" })
      .then(function () { if (bitti) return; bitti = true; clearTimeout(zaman); location.replace(hedef + "/?uygulama=1"); })
      .catch(function () { if (bitti) return; bitti = true; clearTimeout(zaman); hata(); });
  }
  function hata() { $("durum").hidden = true; $("hata").hidden = false; $("tekrar").focus(); }
  $("tekrar").addEventListener("click", dene);
  window.addEventListener("online", dene);
  dene();
})();
