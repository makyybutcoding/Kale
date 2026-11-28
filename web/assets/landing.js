import { hydrateIcons, bindThemeButtons, icon, mountLangSwitcher } from "./common.js";
import { tr } from "./i18n.js";

mountLangSwitcher(document.querySelector(".nav-actions"));
// Mühürdeki yazı çizimin (SVG) içinde; çeviri katmanı çizimlere girmediği için burada çevrilir
document.querySelectorAll(".seal textPath").forEach((tp) => { tp.textContent = tr(tp.textContent); });
hydrateIcons();
bindThemeButtons();
document.getElementById("year").textContent = new Date().getFullYear();

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const $ = (id) => document.getElementById(id);

// ---- Menü gölgesi ----
const nav = $("nav");
const onScroll = () => nav.classList.toggle("scrolled", scrollY > 8);
addEventListener("scroll", onScroll, { passive: true });
onScroll();

// Telefonda menü
const menuBtn = $("nav-menu-btn");
const setMenu = (open) => {
  nav.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.setAttribute("aria-label", open ? "Menüyü kapat" : "Menüyü aç");
  menuBtn.innerHTML = icon(open ? "x" : "menu");
};
menuBtn.addEventListener("click", () => setMenu(!nav.classList.contains("menu-open")));
document.querySelectorAll("#nav-links a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });

// ---------------------------------------------------------------------------
// Tabela: rakamlar gerçek bir istasyon tabelası gibi tek tek döner
// ---------------------------------------------------------------------------
const flapsEl = $("flaps");
const flaps = [];
for (let i = 0; i < 6; i++) {
  if (i === 3) flapsEl.appendChild(Object.assign(document.createElement("span"), { className: "gap" }));
  const f = document.createElement("span");
  f.className = "flap";
  f.innerHTML = `<span class="half top"><span>0</span></span><span class="half bottom"><span>0</span></span>`;
  flapsEl.appendChild(f);
  flaps.push({ el: f, value: 0 });
}

function flipOnce(f, next) {
  const cur = f.value;
  const top = f.el.querySelector(".top span");
  const bottom = f.el.querySelector(".bottom span");
  top.textContent = next;
  const lt = document.createElement("span"); lt.className = "leaf l-top"; lt.innerHTML = `<span>${cur}</span>`;
  const lb = document.createElement("span"); lb.className = "leaf l-bottom"; lb.innerHTML = `<span>${next}</span>`;
  f.el.append(lt, lb);
  f.value = next;
  return new Promise((r) => setTimeout(() => { bottom.textContent = next; lt.remove(); lb.remove(); r(); }, 270));
}

async function flipTo(f, target, delay) {
  await new Promise((r) => setTimeout(r, delay));
  if (reduced) { f.value = target; f.el.querySelector(".top span").textContent = target; f.el.querySelector(".bottom span").textContent = target; return; }
  while (f.value !== target) await flipOnce(f, (f.value + 1) % 10);
}

const codes = ["187018", "402951", "736284", "590317"];
let ci = 0;
function showCode() {
  const code = codes[ci++ % codes.length];
  code.split("").forEach((d, i) => flipTo(flaps[i], Number(d), i * 110));
}

// Geri sayım çubuğu
const bars = $("bars");
bars.innerHTML = "<i></i>".repeat(30);
const barEls = [...bars.children];
const PERIOD = 30 * 60;
let remaining = 28 * 60 + 14;
function tick() {
  remaining = remaining <= 0 ? PERIOD : remaining - 1;
  $("countdown").textContent = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
  const lit = Math.ceil((remaining / PERIOD) * 30);
  barEls.forEach((b, i) => b.classList.toggle("on", i < lit));
}
tick();
setInterval(tick, 1000);
setTimeout(showCode, 300);
setInterval(showCode, 6500);

// Fareyle hafif üç boyutlu eğim
const stage = $("stage"), board = $("board");
if (!reduced && matchMedia("(hover: hover) and (min-width: 981px)").matches) {
  stage.addEventListener("pointermove", (e) => {
    const r = stage.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
    board.style.setProperty("--ry", `${x * 14 - 6}deg`);
    board.style.setProperty("--rx", `${-y * 10 + 3}deg`);
  });
  stage.addEventListener("pointerleave", () => { board.style.removeProperty("--rx"); board.style.removeProperty("--ry"); });
}

// ---------------------------------------------------------------------------
// Akan bant: düz metin ve sunucudaki şifreli karşılığı
// ---------------------------------------------------------------------------
const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const noise = (n) => Array.from({ length: n }, () => CHARS[(Math.random() * 64) | 0]).join("");
const msgs = [
  ["DUYURU", "Cuma 14:00 genel toplantı"],
  ["TOPLANTI", "Satış ekibi · Salı 10:00"],
  ["VERİ", "Acil durum telefonları"],
  ["DUYURU", "Ofis bayram öncesi 13:00'te kapanıyor"],
  ["VERİ", "Masraf beyanı nasıl yapılır?"],
  ["TOPLANTI", "Çeyrek değerlendirme · Büyük salon"],
];
const item = ([k, t]) => `<span class="ticker-item"><span class="k">${k}</span>${t}<span class="c">→ ${noise(22)}…</span></span>`;
$("ticker").innerHTML = (msgs.map(item).join("")).repeat(2);

// ---------------------------------------------------------------------------
// Panel önizlemesi
// ---------------------------------------------------------------------------
const DEMOS = {
  duyuru: () => `
    <div class="w-row"><span class="ic warn">${icon("megaphone")}</span><div><h4>Yeni izin politikası yürürlükte <span class="tag tag-warn">Önemli</span></h4><p>Yıllık izin talepleri artık en az 7 gün önceden iletilmeli.</p><div class="meta"><span>2 saat önce</span><span>23 kişi okudu</span></div></div></div>
    <div class="w-row"><span class="ic">${icon("megaphone")}</span><div><h4>Ofis Cuma 13:00'te kapanıyor</h4><p>Bayram öncesi erken çıkış. Herkese iyi bayramlar!</p><div class="meta"><span>dün</span><span>31 kişi okudu</span></div></div></div>
    <div class="w-row"><span class="ic">${icon("megaphone")}</span><div><h4>Otopark kartları yenilendi</h4><p>Yeni kartlarınızı resepsiyondan alabilirsiniz.</p><div class="meta"><span>3 gün önce</span><span>28 kişi okudu</span></div></div></div>`,
  toplanti: () => `
    <div class="w-row"><span class="ic date"><small>KAS</small><b>27</b></span><div><h4>Çeyrek değerlendirme <span class="tag tag-accent"><span class="dot"></span>Yarın</span></h4><div class="meta"><span>14:00 · 60 dk</span><span>Büyük salon</span></div><p>1. Satış rakamları · 2. Yeni dönem bütçesi · 3. Soru-cevap</p></div></div>
    <div class="w-row"><span class="ic date"><small>ARA</small><b>02</b></span><div><h4>Satış ekibi haftalık</h4><div class="meta"><span>10:00 · 45 dk</span><span>Online</span></div></div></div>
    <div class="w-row"><span class="ic date"><small>ARA</small><b>09</b></span><div><h4>Yılsonu planlama</h4><div class="meta"><span>15:30 · 2 saat</span><span>Toplantı odası 2</span></div></div></div>`,
  veri: () => `
    <div class="w-search">${icon("search")}Kayıtlarda ara</div>
    <div class="w-grid">
      <div class="w-rec"><span class="tag tag-brand">İletişim</span><b>Acil durum telefonları</b><p>Güvenlik: dahili 100\nBilgi işlem: dahili 404</p></div>
      <div class="w-rec"><span class="tag tag-brand">Prosedürler</span><b>Masraf beyanı</b><p>Fişi ay sonuna kadar muhasebeye iletin.</p></div>
      <div class="w-rec"><span class="tag tag-brand">İK</span><b>İzin talep formu</b><p>Yöneticinize en az 7 gün önceden.</p></div>
    </div>`,
  mesaj: () => `
    <div class="w-thread">
      <div class="w-msg"><span class="av">AY</span><div><div class="who"><b>Ayşe Yılmaz</b><span>09:12</span></div><p>Yarınki sevkiyat için forklift ehliyeti olan iki kişi lazım, gönüllü var mı?</p></div></div>
      <div class="w-msg reply"><span class="av">MC</span><div><div class="who"><b>Mehmet Can</b><span>09:15</span></div><p>Ben varım, Emre de olabilir.</p></div></div>
      <div class="w-msg reply mine"><span class="av adm">Y</span><div><div class="who"><b>Yönetim</b><span class="tag tag-brand">Yönetici</span><span>09:17</span></div><p>Teşekkürler, listeyi Şirket verileri'ne ekledim.</p></div></div>
      <div class="w-compose">${icon("lock")}<span>Yanıt yazın: gönderilmeden önce şifrelenir</span></div>
    </div>`,
  erisim: () => `
    <div class="w-leak">${icon("alert")}<div><b>Şifre sızdı mı?</b><p>Şifre anında değişir, sizin dışınızdaki herkes çıkar.</p></div><span class="btn btn-danger btn-sm">Değiştir, herkesi çıkar</span></div>
    <div class="w-people">
      <div><span class="av adm">AY</span><b>Ayşe Yılmaz</b><span class="tag tag-brand">Yönetici</span><span class="on">Çevrimiçi</span></div>
      <div><span class="av">MC</span><b>Mehmet Can</b><span class="tag">Personel</span><span class="on">Çevrimiçi</span><i>Çıkar</i><i class="ban">Engelle</i></div>
      <div><span class="av">EK</span><b>Emre Kaya</b><span class="tag">Personel</span><span class="off">12 dk önce</span><i>Çıkar</i><i class="ban">Engelle</i></div>
    </div>`,
};
const demoBody = $("demo-body");
const demoKeys = Object.keys(DEMOS);
let demoAuto = !reduced, demoIdx = 0;
function showDemo(k) {
  demoIdx = demoKeys.indexOf(k);
  document.querySelectorAll("[data-demo]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.demo === k)));
  demoBody.innerHTML = DEMOS[k]();
}
document.querySelectorAll("[data-demo]").forEach((b) => b.addEventListener("click", () => { demoAuto = false; showDemo(b.dataset.demo); }));
showDemo("duyuru");
// Ziyaretçi dokunana kadar sekmeler kendiliğinden döner (yalnızca bölüm ekrandayken)
const showcase = demoBody.closest(".showcase");
let demoVisible = false;
new IntersectionObserver(([e]) => { demoVisible = e.isIntersecting; }, { threshold: 0.4 }).observe(showcase);
setInterval(() => { if (demoAuto && demoVisible && !document.hidden) showDemo(demoKeys[(demoIdx + 1) % demoKeys.length]); }, 5200);

// ---------------------------------------------------------------------------
// Güvenlik: aynı duyurunun personel ve sunucu gözünden hâli (karıştırma efekti)
// ---------------------------------------------------------------------------
const lensCard = $("lens-card");
const targets = [...lensCard.querySelectorAll("[data-scramble]")].map((el) => ({ el, plain: el.textContent, cipher: noise(Math.max(16, Math.round(el.textContent.length * 1.35))) }));
let lensTimer;
function scrambleTo(mode) {
  clearInterval(lensTimer);
  lensCard.classList.toggle("cipher", mode === "server");
  $("lens-cap").textContent = mode === "server"
    ? "Sunucumuzdaki hâli. Anahtar olmadan bu karakterlerden anlam çıkmaz."
    : "Personelin telefonunda, davet anahtarıyla çözülmüş hâli.";
  if (reduced) { targets.forEach((t) => (t.el.textContent = mode === "server" ? t.cipher : t.plain)); return; }
  let frame = 0;
  const total = 22;
  lensTimer = setInterval(() => {
    frame++;
    targets.forEach((t) => {
      const goal = mode === "server" ? t.cipher : t.plain;
      const keep = Math.floor((frame / total) * goal.length);
      t.el.textContent = goal.slice(0, keep) + noise(Math.max(0, goal.length - keep));
    });
    if (frame >= total) { clearInterval(lensTimer); targets.forEach((t) => (t.el.textContent = mode === "server" ? t.cipher : t.plain)); }
  }, 32);
}
document.querySelectorAll("[data-lens]").forEach((b) => b.addEventListener("click", () => {
  document.querySelectorAll("[data-lens]").forEach((x) => x.setAttribute("aria-selected", String(x === b)));
  scrambleTo(b.dataset.lens);
}));

// Oturumu açık olan biri tanıtım sayfasına gelirse (ör. panelden çıkmadan) doğrudan paneline dönebilsin
fetch("/api/me", { credentials: "same-origin", headers: { accept: "application/json" } })
  .then((r) => (r.ok ? r.json() : null))
  .then((me) => {
    if (!me || !me.company) return;
    const kutu = document.querySelector(".nav-actions");
    if (!kutu) return;
    kutu.querySelectorAll(".nav-login, .btn-primary").forEach((a) => a.remove());
    const a = document.createElement("a");
    a.href = "panel.html";
    a.className = "btn btn-primary btn-sm";
    a.innerHTML = `${icon("arrow")}<span>Panele dön</span>`;
    kutu.appendChild(a);
    document.querySelectorAll('.nav-links a[href="giris.html"]').forEach((g) => { g.href = "panel.html"; g.textContent = "Panele dön"; });

  })
  .catch(() => {});
