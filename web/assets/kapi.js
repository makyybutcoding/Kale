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
    // 0.2.0 ve sonrası açılış ekranı kendi sürümünü bildirir ("&surum=..."); bildirmeyen uygulama
    // otomatik güncellemesi olmayan eski sürümdür (0.1.x): bir kez yeniden kurulsun diye uyarı gösterilir.
    var sm = /[?&]surum=([0-9][0-9A-Za-z.+-]{0,20})(&|$)/.exec(location.search);
    if (sm) localStorage.setItem("kale.surum", sm[1]);
    if (localStorage.getItem("kale.uygulama") === "1") {
      document.documentElement.classList.add("uygulama");
      if (!localStorage.getItem("kale.surum") && sessionStorage.getItem("kale.eski-uyari") !== "kapali") {
        document.addEventListener("DOMContentLoaded", eskiSurumUyarisi);
      }
    }
  } catch (e) { /* depolama kapalı */ }
  function eskiSurumUyarisi() {
    var d = document.createElement("div");
    d.className = "eski-surum";
    d.setAttribute("role", "status");
    var m = document.createElement("span");
    m.textContent = "Kale uygulamasının yeni sürümü kendini otomatik güncelliyor. Bir kez yeniden kurmanız yeterli.";
    var a = document.createElement("a");
    a.href = new URL("indir/KaleSetup.exe", location.href).href;
    a.setAttribute("download", "KaleSetup.exe");
    a.textContent = "Yeni sürümü indir";
    var k = document.createElement("button");
    k.type = "button"; k.textContent = "Kapat";
    k.addEventListener("click", function () {
      try { sessionStorage.setItem("kale.eski-uyari", "kapali"); } catch (e) {}
      d.remove();
    });
    d.append(m, a, k);
    document.body.prepend(d);
  }
  if (/(^|;\s*)kale_test_ok=1(;|$)/.test(document.cookie)) return;
  // Dönüş adresi "#" kısmında taşınır: davet bağlantısının anahtarı (#davet=...) sunucuya HİÇ gitmesin.
  var dondur = location.pathname + location.search + location.hash;
  location.replace(new URL("kilit.html#r=" + encodeURIComponent(dondur), location.href).href);
})();
