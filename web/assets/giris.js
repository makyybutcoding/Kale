import { api, hydrateIcons, bindThemeButtons, setBusy, icon, mountLangSwitcher } from "./common.js";
import { cryptoAvailable, parseInvite, saveDk, fingerprint, ownerDerive, unwrapDk, b64 } from "./crypto.js";

mountLangSwitcher(document.querySelector(".auth-top"));
hydrateIcons();
bindThemeButtons();

const $ = (id) => document.getElementById(id);
const remember = (k, v) => { try { v === undefined ? null : localStorage.setItem(k, v); return localStorage.getItem(k) || ""; } catch { return ""; } };

// ---- Sekmeler ----
const tabs = document.querySelectorAll("[data-tab]");
function showTab(name) {
  tabs.forEach((t) => t.setAttribute("aria-selected", String(t.dataset.tab === name)));
  $("staff-form").hidden = name !== "staff";
  $("owner-form").hidden = name !== "owner";
  $("title").textContent = name === "staff" ? "Şirket kanalına giriş" : "Yönetici girişi";
  $("subtitle").textContent = name === "staff"
    ? "Şirket adını ve yöneticinizden aldığınız şifreyi girin."
    : "Şirket adınız ve yönetici parolanızla yönetim paneline girin.";
  (name === "staff" ? $("s-company") : $("o-company")).focus();
}
tabs.forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));

// ---- Parola göster/gizle ----
document.querySelectorAll("[data-reveal]").forEach((b) => {
  const input = $(b.dataset.reveal);
  const paint = () => (b.innerHTML = icon(input.type === "password" ? "eye" : "eyeOff"));
  paint();
  b.addEventListener("click", () => { input.type = input.type === "password" ? "text" : "password"; paint(); });
});

// ---- OTP kutuları ----
const otpBox = $("otp");
const cells = [...otpBox.querySelectorAll("input")];
function setDigits(str, start = 0) {
  const digits = str.replace(/\D/g, "").slice(0, 6 - start);
  digits.split("").forEach((d, i) => { cells[start + i].value = d; });
  cells.forEach((c) => c.classList.toggle("filled", !!c.value));
  const next = cells.find((c) => !c.value);
  (next || cells[5]).focus();
  if (cells.every((c) => c.value) && $("s-company").value.trim() && $("s-name").value.trim()) {
    $("staff-form").requestSubmit();
  }
}
cells.forEach((cell, i) => {
  cell.addEventListener("input", () => {
    otpBox.classList.remove("error");
    const v = cell.value.replace(/\D/g, "");
    cell.value = "";
    if (v) setDigits(v, i);
    else cell.classList.remove("filled");
  });
  cell.addEventListener("keydown", (e) => {
    if (e.key === "Backspace" && !cell.value && i > 0) { cells[i - 1].value = ""; cells[i - 1].classList.remove("filled"); cells[i - 1].focus(); e.preventDefault(); }
    if (e.key === "ArrowLeft" && i > 0) cells[i - 1].focus();
    if (e.key === "ArrowRight" && i < 5) cells[i + 1].focus();
  });
  cell.addEventListener("paste", (e) => {
    e.preventDefault();
    setDigits((e.clipboardData || window.clipboardData).getData("text"), 0);
  });
  cell.addEventListener("focus", () => cell.select());
});

function showError(id, msg) {
  const el = $(id);
  el.innerHTML = icon("alert") + `<div></div>`;
  el.lastChild.textContent = msg;
  el.hidden = !msg;
}

// ---- Davet bağlantısı ----
async function handleInvite() {
  const inv = parseInvite(location.hash);
  if (!inv) return;
  history.replaceState(null, "", location.pathname); // anahtarı adres çubuğundan sil
  if (!cryptoAvailable()) return;
  saveDk(inv.company, inv.dk);
  $("s-company").value = inv.company;
  $("invite-fp").textContent = "Parmak izi " + (await fingerprint(inv.dk));
  $("invite-banner").hidden = false;
  $("s-name").focus();
}

// ---- Personel girişi ----
$("staff-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("staff-error", "");
  const company = $("s-company").value.trim();
  const display_name = $("s-name").value.trim();
  const code = cells.map((c) => c.value).join("");
  if (!company) return showError("staff-error", "Lütfen şirket adını girin.");
  if (display_name.length < 2) return showError("staff-error", "Lütfen adınızı ve soyadınızı girin.");
  if (code.length !== 6) { otpBox.classList.add("error"); return showError("staff-error", "Şirket şifresi 6 haneli olmalıdır."); }

  const btn = e.submitter || $("staff-form").querySelector("button[type=submit]");
  setBusy(btn, true, "Doğrulanıyor");
  try {
    await api("/login/staff", { method: "POST", body: { name: company, code, display_name } });
    remember("kale.lastCompany", company.split(/\s+/).join(" "));
    remember("kale.lastName", display_name);
    location.href = "panel.html";
  } catch (err) {
    setBusy(btn, false);
    otpBox.classList.add("error");
    cells.forEach((c) => { c.value = ""; c.classList.remove("filled"); });
    cells[0].focus();
    showError("staff-error", err.message);
  }
});

// ---- Yönetici girişi ----
$("owner-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("owner-error", "");
  const company = $("o-company").value.trim();
  const password = $("o-pass").value;
  if (!company || !password) return showError("owner-error", "Şirket adı ve parola gerekli.");
  if (!cryptoAvailable()) return showError("owner-error", "Bu tarayıcıda güvenli şifreleme kullanılamıyor (HTTPS gerekli).");

  const btn = e.submitter || $("owner-form").querySelector("button[type=submit]");
  setBusy(btn, true, "Anahtar türetiliyor");
  try {
    const { kdf_salt } = await api("/companies/salt?name=" + encodeURIComponent(company));
    const { authKey, kek } = await ownerDerive(password, kdf_salt);
    const res = await api("/login/owner", { method: "POST", body: { name: company, auth_key: b64(authKey) } });
    const dk = await unwrapDk(kek, res.wrapped_dk, res.wrap_iv);
    saveDk(res.company, dk);
    remember("kale.lastCompany", res.company);
    location.href = "panel.html";
  } catch (err) {
    setBusy(btn, false);
    showError("owner-error", err.status ? err.message : "Şifreleme anahtarı açılamadı.");
  }
});

// ---- Başlangıç ----
if (!cryptoAvailable()) $("no-crypto").hidden = false;
$("s-company").value = remember("kale.lastCompany");
$("o-company").value = remember("kale.lastCompany");
$("s-name").value = remember("kale.lastName");
if (location.hash === "#yonetici") showTab("owner");
handleInvite();
