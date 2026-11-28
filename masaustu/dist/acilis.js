// Açılış ekranı: önce yeni sürüm var mı bakar (varsa indirip kurar, uygulama yeniden açılır), sonra
// Kale sunucusuna ulaşılabiliyorsa siteyi açar; ulaşılamıyorsa "tekrar dene" gösterir.
(function () {
  var hedef = decodeURIComponent(location.hash.slice(1)) || "https://kale-wine.vercel.app";
  if (!/^https:\/\/[^/]+$/.test(hedef)) hedef = "https://kale-wine.vercel.app";

  var en = !/^tr\b/i.test(navigator.language || "tr");
  var T = en
    ? { b: "Connecting…", g: "Updating Kale to version ", h: "No internet connection, or Kale can't be reached.", t: "Try again", f: "End-to-end encrypted · Internal communication" }
    : { b: "Bağlanıyor…", g: "Kale güncelleniyor: sürüm ", h: "İnternet bağlantısı yok ya da Kale'ye ulaşılamıyor.", t: "Tekrar dene", f: "Uçtan uca şifreli · Şirket içi iletişim" };
  if (en) document.documentElement.lang = "en";
  var $ = function (id) { return document.getElementById(id); };
  $("metin").textContent = T.b; $("hata-metin").textContent = T.h; $("tekrar").textContent = T.t; $("foot").textContent = T.f;

  var SURUM = "0.2.1"; // tauri.conf.json ile aynı (site eski uygulamaları bundan ayırır)

  // Güncelleme (yalnızca uygulamanın içinde; komutlar yalnızca bu yerel ekrana açık)
  var ic = window.__TAURI_INTERNALS__;
  function guncelleme() {
    if (!ic || !ic.invoke) return Promise.resolve();
    // Süre sınırı yalnızca denetim için; indirme/kurma başladıysa bitmesi beklenir (Rust: 120 sn sınır)
    var sinir = new Promise(function (ok) { setTimeout(function () { ok(null); }, 9000); });
    return Promise.race([sinir, ic.invoke("guncelleme_denetle")]).then(function (yeni) {
      if (!yeni) return;
      $("metin").textContent = T.g + yeni + "…";
      // Başarılı olursa uygulama kendini kapatıp yeni sürümle açılır; olmazsa normal devam
      return ic.invoke("guncelle");
    }).catch(function () {});
  }

  function dene() {
    $("durum").hidden = false; $("hata").hidden = true;
    var bitti = false;
    var zaman = setTimeout(function () { if (!bitti) { bitti = true; hata(); } }, 10000);
    fetch(hedef + "/favicon.svg?" + Date.now(), { mode: "no-cors", cache: "no-store" })
      .then(function () { if (bitti) return; bitti = true; clearTimeout(zaman); location.replace(hedef + "/?uygulama=1&surum=" + SURUM); })
      .catch(function () { if (bitti) return; bitti = true; clearTimeout(zaman); hata(); });
  }
  function hata() { $("durum").hidden = true; $("hata").hidden = false; $("tekrar").focus(); }
  $("tekrar").addEventListener("click", dene);
  window.addEventListener("online", dene);
  guncelleme().then(function () { $("metin").textContent = T.b; dene(); });
})();
