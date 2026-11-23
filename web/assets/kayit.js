import { api, hydrateIcons, bindThemeButtons, setBusy, icon, mountLangSwitcher } from "./common.js";
import { cryptoAvailable, setupCompanyKeys, saveDk } from "./crypto.js";

mountLangSwitcher(document.querySelector(".auth-top"));
hydrateIcons();
bindThemeButtons();

const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const planParam = params.get("plan");
if (planParam === "aylik" || planParam === "yillik") document.querySelector(`input[name=plan][value=${planParam}]`).checked = true;
if (!cryptoAvailable()) $("no-crypto").hidden = false;

document.querySelectorAll("[data-reveal]").forEach((b) => {
  const input = $(b.dataset.reveal);
  const paint = () => (b.innerHTML = icon(input.type === "password" ? "eye" : "eyeOff"));
  paint();
  b.addEventListener("click", () => { input.type = input.type === "password" ? "text" : "password"; paint(); });
});

function strength(p) {
  if (!p) return 0;
  let s = 0;
  if (p.length >= 10) s++;
  if (p.length >= 14) s++;
  if (/[a-zçğıöşü]/.test(p) && /[A-ZÇĞİÖŞÜ]/.test(p)) s++;
  if (/\d/.test(p) && /[^\p{L}\d]/u.test(p)) s++;
  return Math.max(1, Math.min(4, s));
}
const labels = ["", "Zayıf", "Orta", "İyi", "Güçlü"];
$("pass").addEventListener("input", () => {
  const s = strength($("pass").value);
  $("strength").dataset.s = s;
  $("strength-label").textContent = labels[s];
});

function err(id, msg) {
  const el = $(id);
  el.innerHTML = icon("alert") + "<div></div>";
  el.lastChild.textContent = msg;
  el.hidden = !msg;
}

function goStep(n) {
  $("step1").hidden = n !== 1;
  $("step2").hidden = n !== 2;
  $("st2").classList.toggle("on", n === 2);
  $("step-sub").textContent = n === 1
    ? "Önce şirketinizi ve yönetici parolanızı belirleyin."
    : "Planınızı ve şirket şifresinin yenilenme sıklığını seçin.";
}

$("next").addEventListener("click", () => {
  err("err1", "");
  const company = $("company").value.trim();
  const p = $("pass").value;
  if (company.length < 2) return err("err1", "Şirket adı en az 2 karakter olmalıdır.");
  if (p.length < 10) return err("err1", "Yönetici parolası en az 10 karakter olmalıdır.");
  if (p !== $("pass2").value) return err("err1", "Parolalar birbiriyle eşleşmiyor.");
  $("sum-company").textContent = company;
  goStep(2);
});
$("back").addEventListener("click", () => goStep(1));
["company", "pass", "pass2"].forEach((id) =>
  $(id).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("next").click(); } })
);

$("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  err("err2", "");
  if (!$("ack").checked) return err("err2", "Devam etmek için onay kutusunu işaretleyin.");
  if (!cryptoAvailable()) return err("err2", "Bu tarayıcıda güvenli şifreleme kullanılamıyor (HTTPS gerekli).");

  const btn = $("submit");
  setBusy(btn, true, "Şifreleme anahtarı üretiliyor");
  try {
    const company = $("company").value.trim();
    const { dk, payload } = await setupCompanyKeys($("pass").value);
    const res = await api("/companies", {
      method: "POST",
      body: {
        name: company,
        plan: document.querySelector("input[name=plan]:checked").value,
        period: Number(document.querySelector("input[name=period]:checked").value),
        ...payload,
      },
    });
    saveDk(res.company, dk);
    try { localStorage.setItem("kale.lastCompany", res.company); } catch { /* yok */ }
    location.href = "panel.html#hosgeldin";
  } catch (ex) {
    setBusy(btn, false);
    if (ex.status === 409) { goStep(1); err("err1", ex.message); $("company").focus(); return; }
    err("err2", ex.message);
  }
});
