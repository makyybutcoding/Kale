/* Kale — "2100" görsel katmanı: hareket ve ışık efektleri.
   Yalnızca süs: hiçbir efekt veri okumaz, ağ isteği atmaz, tıklamayı engellemez (hepsi pointer-events: none).
   Hareket azaltma tercihi açıksa parçacıklar, imleç ışığı ve harf efektleri hiç başlamaz. */
(function () {
  "use strict";
  var root = document.documentElement;

  // Varsayılan tema koyu (kullanıcı açık temayı seçtiyse o kalır). Sayfa boyanmadan önce çalışır.
  try { if (!localStorage.getItem("kale.theme")) root.dataset.theme = "dark"; }
  catch (e) { root.dataset.theme = "dark"; }
  root.classList.add("js-gelecek");

  // Sayfalar arası geçiş, yeni bir gezinmeyle yarıda kesilirse tarayıcı geçişi iptal eder;
  // bu beklenen bir durum, konsola hata olarak düşmesin.
  function gecisiSustur(e) {
    var vt = e && e.viewTransition;
    if (!vt) return;
    ["ready", "finished", "updateCallbackDone"].forEach(function (k) { if (vt[k] && vt[k].catch) vt[k].catch(function () {}); });
  }
  addEventListener("pagereveal", gecisiSustur);
  addEventListener("pageswap", gecisiSustur);

  var azHareket = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var inceImlec = matchMedia("(hover: hover) and (pointer: fine)").matches;

  function hazir(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }

  hazir(function () {
    zemin();
    isikBagla();
    if (!azHareket) {
      perde();
      paketler();
      document.querySelectorAll(".hero, .auth-side, .gate, .cta").forEach(parcaciklar);
      if (inceImlec) { imlecIsigi(); imlecHalkasi(); miknatis(); egim(); }
      ilerlemeCubugu();
      derinlik();
    }
    belirme();
    dalga();
    panelGecisi();
  });

  // ---- Arka plan: aurora + ızgara (sabit, içeriğin arkasında) ----
  function zemin() {
    if (document.querySelector(".zemin")) return;
    var z = document.createElement("div");
    z.className = "zemin";
    z.setAttribute("aria-hidden", "true");
    z.innerHTML = '<i class="au au1"></i><i class="au au2"></i><i class="au au3"></i>';
    document.body.prepend(z);
  }

  // ---- Kartlarda imleci izleyen ışık (yalnızca CSS değişkeni; yerleşimi değiştirmez) ----
  var ISIKLI = ".card, .entry, .record, .price, .w-row, .w-rec, .window, .lens-card, .dl-steps li, .choice, .thread, .tabs button, .faq details, .steps li";
  function isikBagla() {
    if (!inceImlec) return;
    document.addEventListener("pointermove", function (e) {
      var el = e.target.closest && e.target.closest(ISIKLI);
      if (!el) return;
      var r = el.getBoundingClientRect();
      el.style.setProperty("--mx", (e.clientX - r.left) + "px");
      el.style.setProperty("--my", (e.clientY - r.top) + "px");
    }, { passive: true });
  }

  // ---- İmleç ışığı: sayfada yumuşak bir hale ----
  function imlecIsigi() {
    var d = document.createElement("div");
    d.className = "imlec-isik";
    d.setAttribute("aria-hidden", "true");
    document.body.appendChild(d);
    var x = innerWidth / 2, y = innerHeight / 3, tx = x, ty = y, calisiyor = false;
    function ad() {
      x += (tx - x) * 0.14; y += (ty - y) * 0.14;
      d.style.transform = "translate3d(" + (x - 300) + "px," + (y - 300) + "px,0)";
      if (Math.abs(tx - x) + Math.abs(ty - y) > 0.5) requestAnimationFrame(ad); else calisiyor = false;
    }
    addEventListener("pointermove", function (e) {
      tx = e.clientX; ty = e.clientY; d.classList.add("acik");
      if (!calisiyor) { calisiyor = true; requestAnimationFrame(ad); }
    }, { passive: true });
    document.addEventListener("pointerleave", function () { d.classList.remove("acik"); });
  }

  // ---- Üstte kaydırma ilerleme çizgisi (tanıtım sayfası) ----
  function ilerlemeCubugu() {
    if (!document.querySelector(".nav")) return;
    var b = document.createElement("div");
    b.className = "ilerleme";
    b.setAttribute("aria-hidden", "true");
    document.body.appendChild(b);
    var bekliyor = false;
    function guncelle() {
      bekliyor = false;
      var h = document.documentElement.scrollHeight - innerHeight;
      b.style.transform = "scaleX(" + (h > 0 ? Math.min(1, scrollY / h) : 0) + ")";
    }
    addEventListener("scroll", function () { if (!bekliyor) { bekliyor = true; requestAnimationFrame(guncelle); } }, { passive: true });
    guncelle();
  }

  // ---- Parçacık ağı: bağlantılı noktalar (kanvas, görünmüyorsa durur) ----
  function parcaciklar(kap) {
    if (kap.querySelector(":scope > canvas.parcacik")) return;
    var c = document.createElement("canvas");
    c.className = "parcacik";
    c.setAttribute("aria-hidden", "true");
    kap.prepend(c);
    var ctx = c.getContext("2d");
    if (!ctx) return;
    var dpr = Math.min(2, devicePixelRatio || 1), W = 0, H = 0, noktalar = [], gorunur = true, imlec = null, kare = 0;
    function renk() {
      var v = getComputedStyle(kap).getPropertyValue("--parcacik").trim();
      return v || "140, 160, 255";
    }
    var rgb = renk();
    function boyut() {
      var r = kap.getBoundingClientRect();
      W = Math.max(1, r.width); H = Math.max(1, r.height);
      c.width = W * dpr; c.height = H * dpr; c.style.width = W + "px"; c.style.height = H + "px";
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      var n = Math.min(70, Math.round(W * H / 15000));
      noktalar = [];
      for (var i = 0; i < n; i++) noktalar.push({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .35, vy: (Math.random() - .5) * .35, r: Math.random() * 1.6 + .6 });
    }
    function ciz() {
      if (!gorunur || document.hidden) { kare = 0; return; }
      if (kayiyor) { kare = requestAnimationFrame(ciz); return; }
      ctx.clearRect(0, 0, W, H);
      var esik = 130, i, j, p, q, dx, dy, d2;
      for (i = 0; i < noktalar.length; i++) {
        p = noktalar[i];
        p.x += p.vx; p.y += p.vy;
        if (p.x < 0 || p.x > W) p.vx *= -1;
        if (p.y < 0 || p.y > H) p.vy *= -1;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283); ctx.fillStyle = "rgba(" + rgb + ",.7)"; ctx.fill();
        for (j = i + 1; j < noktalar.length; j++) {
          q = noktalar[j]; dx = p.x - q.x; dy = p.y - q.y; d2 = dx * dx + dy * dy;
          if (d2 < esik * esik) {
            ctx.strokeStyle = "rgba(" + rgb + "," + (0.22 * (1 - Math.sqrt(d2) / esik)).toFixed(3) + ")";
            ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
          }
        }
        if (imlec) {
          dx = p.x - imlec.x; dy = p.y - imlec.y; d2 = dx * dx + dy * dy;
          if (d2 < 180 * 180) {
            ctx.strokeStyle = "rgba(" + rgb + "," + (0.45 * (1 - Math.sqrt(d2) / 180)).toFixed(3) + ")";
            ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(imlec.x, imlec.y); ctx.stroke();
          }
        }
      }
      kare = requestAnimationFrame(ciz);
    }
    function baslat() { if (!kare && gorunur && !document.hidden) kare = requestAnimationFrame(ciz); }
    boyut();
    if ("ResizeObserver" in window) new ResizeObserver(function () { boyut(); }).observe(kap);
    if ("IntersectionObserver" in window) new IntersectionObserver(function (e) { gorunur = e[0].isIntersecting; baslat(); }).observe(kap);
    document.addEventListener("visibilitychange", baslat);
    new MutationObserver(function () { rgb = renk(); }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    if (inceImlec) {
      kap.addEventListener("pointermove", function (e) { var r = kap.getBoundingClientRect(); imlec = { x: e.clientX - r.left, y: e.clientY - r.top }; }, { passive: true });
      kap.addEventListener("pointerleave", function () { imlec = null; });
    }
    baslat();
  }

  // ---- Kaydırınca beliren öğeler (sıralı gecikmeyle) + harf çözülme + sayaç ----
  var BELIREN = [
    ".section .eyebrow", ".section h2", ".split-head p", ".panels-head p", ".steps li", ".tabs button", ".window",
    ".mini-features > div", ".facts li", ".lens", ".price-head p", ".price", ".faq details", ".cta", ".footer-grid > *",
    ".dl-steps li", ".dl-feats > div", ".dl-steps h2"
  ].join(",");
  function belirme() {
    var els = [].slice.call(document.querySelectorAll(BELIREN));
    if (!els.length) return;
    if (!("IntersectionObserver" in window) || azHareket) return;
    els.forEach(function (el) {
      var kardes = [].filter.call(el.parentElement.children, function (k) { return k.matches(BELIREN); });
      el.style.setProperty("--sira", Math.min(8, kardes.indexOf(el)));
      el.classList.add("bek");
    });
    var io = new IntersectionObserver(function (girdiler) {
      girdiler.forEach(function (g) {
        if (!g.isIntersecting) return;
        var el = g.target;
        el.classList.add("gz");
        io.unobserve(el);
        if (el.classList.contains("eyebrow")) cozul(el);
        el.querySelectorAll && el.querySelectorAll(".amount b").forEach(say);
      });
    }, { rootMargin: "0px 0px 12% 0px", threshold: 0 });
    els.forEach(function (el) { io.observe(el); });
  }

  // Harf çözülme: metin bir anlığına rastgele karakterlerden "çözülerek" belirir
  var HARF = "ABCDEFGHIJKLMNOPRSTUVYZ0123456789#%&*<>/";
  function cozul(el) {
    var hedef = el.textContent, adim = 0, toplam = 16;
    if (!hedef || hedef.length > 60) return;
    el.setAttribute("aria-label", hedef);
    var t = setInterval(function () {
      adim++;
      var acik = Math.floor(hedef.length * adim / toplam), s = "";
      for (var i = 0; i < hedef.length; i++) s += (i < acik || hedef[i] === " ") ? hedef[i] : HARF[(Math.random() * HARF.length) | 0];
      el.textContent = s;
      if (adim >= toplam) { clearInterval(t); el.textContent = hedef; el.removeAttribute("aria-label"); }
    }, 38);
  }

  // Fiyat sayacı: ₺0'dan gerçek tutara
  function say(b) {
    var m = /^(\D*)(\d+)(.*)$/.exec(b.textContent);
    if (!m) return;
    var son = +m[2], bas = performance.now(), sure = 900;
    function ad(t) {
      var k = Math.min(1, (t - bas) / sure), e = 1 - Math.pow(1 - k, 3);
      b.textContent = m[1] + Math.round(son * e) + m[3];
      if (k < 1) requestAnimationFrame(ad);
    }
    requestAnimationFrame(ad);
  }

  // ---- Düğmelerde tıklama dalgası ----
  function dalga() {
    document.addEventListener("pointerdown", function (e) {
      var b = e.target.closest && e.target.closest(".btn, .icon-btn, .nav-item, .tabbar button, .chip, .segmented button");
      if (!b) return;
      var r = b.getBoundingClientRect();
      b.style.setProperty("--dx", (e.clientX - r.left) + "px");
      b.style.setProperty("--dy", (e.clientY - r.top) + "px");
      b.classList.remove("dalga"); void b.offsetWidth; b.classList.add("dalga");
      setTimeout(function () { b.classList.remove("dalga"); }, 650);
    }, { passive: true });
  }

  // ---- Panel: bölüm değişince içerik sırayla belirir (30 sn'lik yenilemelerde değil) ----
  function panelGecisi() {
    var icerik = document.getElementById("content");
    if (!icerik) return;
    var son = null;
    new MutationObserver(function () {
      var v = icerik.querySelector(":scope > .view");
      if (!v) return;
      var etkin = document.querySelector("[data-view][aria-current='page']");
      var simdi = etkin ? etkin.dataset.view : "";
      if (simdi !== son) {
        v.classList.add("ilk"); son = simdi;
        if (!azHareket) v.querySelectorAll(".stat b").forEach(say);
      }
    }).observe(icerik, { childList: true });
  }

  // ---- İlk girişte açılış perdesi (oturum başına bir kez, yalnızca tanıtım sayfasında) ----
  function perde() {
    if (!document.querySelector(".hero")) return;
    try { if (sessionStorage.getItem("kale.perde")) return; sessionStorage.setItem("kale.perde", "1"); } catch (e) { return; }
    var d = document.createElement("div");
    d.className = "perde";
    d.setAttribute("aria-hidden", "true");
    d.innerHTML = '<div class="perde-ic"><span class="perde-logo"><svg viewBox="0 0 100 100"><path fill="currentColor" fill-rule="evenodd" d="M28 30 V18 a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 v7 h5.5 v-7 a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 v7 h5.5 v-7 a2 2 0 0 1 2-2 h7 a2 2 0 0 1 2 2 V78 a4 4 0 0 1-4 4 H32 a4 4 0 0 1-4-4 Z M50 41 a9 9 0 0 1 5.66 15.99 L58 72 H42 L44.34 56.99 A9 9 0 0 1 50 41 Z"/></svg></span><b>kale</b><i></i></div>';
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 1700);
  }

  // ---- Izgara çizgileri boyunca akan veri paketleri ----
  function paketler() {
    var z = document.querySelector(".zemin");
    if (!z || document.querySelector(".app")) return; // panel bir çalışma ekranı: orada akış yok
    var n = innerWidth < 700 ? 4 : 9;
    for (var i = 0; i < n; i++) {
      var p = document.createElement("i");
      var dikey = i % 3 === 0;
      p.className = "paket " + (dikey ? "dikey" : "yatay");
      var hucre = 56 * (1 + Math.floor(Math.random() * 14));
      p.style.setProperty(dikey ? "--x" : "--y", hucre + "px");
      p.style.setProperty("--sure", (7 + Math.random() * 9).toFixed(1) + "s");
      p.style.setProperty("--gecik", (-Math.random() * 14).toFixed(1) + "s");
      z.appendChild(p);
    }
  }

  // ---- İmleç halkası: geriden gelir, tıklanabilir şeylerin üstünde büyür ----
  function imlecHalkasi() {
    var h = document.createElement("div");
    h.className = "imlec-halka";
    h.setAttribute("aria-hidden", "true");
    document.body.appendChild(h);
    var x = -100, y = -100, tx = x, ty = y, calisiyor = false;
    var TIK = "a, button, input, select, textarea, label, summary, [role='tab'], .entry, .record, .stat";
    function ad() {
      x += (tx - x) * 0.22; y += (ty - y) * 0.22;
      h.style.transform = "translate3d(" + x + "px," + y + "px,0)";
      if (Math.abs(tx - x) + Math.abs(ty - y) > 0.3) requestAnimationFrame(ad); else calisiyor = false;
    }
    addEventListener("pointermove", function (e) {
      tx = e.clientX; ty = e.clientY; h.classList.add("acik");
      var t = e.target.closest && e.target.closest(TIK);
      h.classList.toggle("buyuk", !!t);
      if (!calisiyor) { calisiyor = true; requestAnimationFrame(ad); }
    }, { passive: true });
    addEventListener("pointerdown", function () { h.classList.add("bas"); }, { passive: true });
    addEventListener("pointerup", function () { h.classList.remove("bas"); }, { passive: true });
    document.addEventListener("pointerleave", function () { h.classList.remove("acik"); });
  }

  // ---- Mıknatıs: tanıtım sayfasındaki ana düğmeler imlece doğru hafifçe çekilir ----
  function miknatis() {
    document.querySelectorAll(".hero-cta .btn, .cta-actions .btn, .dl-cta .btn, .nav-actions .btn-primary").forEach(function (b) {
      b.classList.add("miknatisli");
      b.addEventListener("pointermove", function (e) {
        var r = b.getBoundingClientRect();
        var dx = (e.clientX - r.left - r.width / 2) / r.width, dy = (e.clientY - r.top - r.height / 2) / r.height;
        b.style.setProperty("--mx2", (dx * 10).toFixed(1) + "px");
        b.style.setProperty("--my2", (dy * 8).toFixed(1) + "px");
      });
      b.addEventListener("pointerleave", function () { b.style.setProperty("--mx2", "0px"); b.style.setProperty("--my2", "0px"); });
    });
  }

  // ---- 3D eğim: fiyat ve önizleme kartları imlece göre eğilir ----
  function egim() {
    document.querySelectorAll(".price, .window, .lens-card, .dl-steps li").forEach(function (k) {
      k.classList.add("egik");
      k.addEventListener("pointermove", function (e) {
        var r = k.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        k.style.setProperty("--egY", (px * 7).toFixed(2) + "deg");
        k.style.setProperty("--egX", (-py * 7).toFixed(2) + "deg");
      });
      k.addEventListener("pointerleave", function () { k.style.setProperty("--egY", "0deg"); k.style.setProperty("--egX", "0deg"); });
    });
  }

  // ---- Derinlik: kaydırınca sahne ve arka plan farklı hızda kayar ----
  function derinlik() {
    var hedefler = [[".hero-stage", -0.12], [".hero h1", 0.06], [".zemin .au1", -0.08], [".zemin .au3", -0.15]]
      .map(function (h) { return [document.querySelector(h[0]), h[1]]; }).filter(function (h) { return h[0]; });
    if (!hedefler.length) return;
    var bekliyor = false;
    function guncelle() {
      bekliyor = false;
      var y = Math.min(scrollY, 1400);
      hedefler.forEach(function (h) { h[0].style.translate = "0 " + (y * h[1]).toFixed(1) + "px"; });
    }
    addEventListener("scroll", function () { if (!bekliyor) { bekliyor = true; requestAnimationFrame(guncelle); } }, { passive: true });
    guncelle();
  }

  // ---- Kaydırma sürerken süs animasyonları duraklar (akıcı kaydırma için) ----
  var kayiyor = false;
  (function () {
    var t = 0;
    addEventListener("scroll", function () {
      if (!kayiyor) { kayiyor = true; root.classList.add("kayiyor"); }
      clearTimeout(t);
      t = setTimeout(function () { kayiyor = false; root.classList.remove("kayiyor"); }, 160);
    }, { passive: true });
  })();
})();
