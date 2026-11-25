import { api, hydrateIcons, bindThemeButtons, icon, mountLangSwitcher } from "./common.js";
import { tr } from "./i18n.js";

mountLangSwitcher(document.querySelector(".gate-tools"));
document.querySelectorAll(".gate-seal textPath").forEach((tp) => { tp.textContent = tr(tp.textContent); });
hydrateIcons();
bindThemeButtons();

const $ = (id) => document.getElementById(id);

// Girişten sonra dönülecek sayfa. Adres "#r=" içinde gelir (sunucuya gitmez; davet anahtarı içerebilir).
// Yalnızca bu sitedeki bir sayfaya dönülür: adres tam olarak çözülüp kaynağı (origin) karşılaştırılır;
// sekme / satır sonu gibi gizli karakterlerle yapılan "başka siteye yönlendirme" denemeleri reddedilir.
function hedef() {
  const r = new URLSearchParams(location.hash.slice(1)).get("r") || "";
  if (!r.startsWith("/") || /[\u0000-\u001f\u007f\\]/.test(r)) return "./";
  try {
    const u = new URL(r, location.origin);
    if (u.origin !== location.origin) return "./";
    return u.pathname + u.search + u.hash;
  } catch { return "./"; }
}
const gec = () => location.replace(hedef());

// Kapı kapalıysa (yerel geliştirme) ya da zaten girilmişse beklemeden geç
api("/test-kapisi").then((d) => {
  if (!d.acik) document.cookie = "kale_test_ok=1; Path=/; SameSite=Lax; Max-Age=2592000";
  if (d.girildi) gec();
}).catch(() => {});

$("pw-toggle").addEventListener("click", () => {
  const show = $("pw").type === "password";
  $("pw").type = show ? "text" : "password";
  $("pw-toggle").innerHTML = icon(show ? "eyeOff" : "eye");
  $("pw-toggle").setAttribute("aria-label", tr(show ? "Parolayı gizle" : "Parolayı göster"));
});

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = $("pw").value.trim();
  const err = $("err");
  if (!pw) { err.textContent = tr("Test parolasını girin."); err.hidden = false; $("pw").focus(); return; }
  const go = $("go");
  go.disabled = true;
  go.innerHTML = `<span class="spinner"></span>${tr("Kontrol ediliyor…")}`;
  try {
    await api("/test-kapisi", { method: "POST", body: { parola: pw } });
    $("card").classList.add("open");
    go.innerHTML = `${icon("check")}${tr("Kapı açıldı")}`;
    setTimeout(gec, 650);
  } catch (ex) {
    err.textContent = ex.message; err.hidden = false;
    const card = $("card"); card.classList.remove("shake"); void card.offsetWidth; card.classList.add("shake");
    go.disabled = false;
    go.innerHTML = `${icon("key")}${tr("Kapıyı aç")}`;
    $("pw").select();
  }
});
$("pw").focus();
