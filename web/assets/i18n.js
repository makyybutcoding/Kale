// Kale — çeviri katmanı.
//
// Türkçe metin anahtardır: sayfalar ve kod Türkçe yazılır, seçili dil başka bir dilse
// sayfada beliren her Türkçe metin (sonradan eklenenler, pencereler, bildirimler ve
// sunucu hata mesajları dahil) sözlükten çevrilir. Sözlükler: assets/i18n/<dil>.json
//
//  - Düz anahtar:      "Duyurular": "Announcements"
//  - Kalıp anahtar:    "{n} kişi okudu": "{n} people read"   (değişken parçalar)
//  - Karışık öğe:      içinde <b>, <a> gibi biçimli parçalar olan bir paragraf bütün olarak
//                      (innerHTML) çevrilir; sözlükte yoksa parça parça çevrilir.
//  - translate="no":   kullanıcının yazdığı içerik (duyuru metni, ad, şirket) asla çevrilmez.

export const LANGS = [
  { code: "tr", name: "Türkçe", locale: "tr-TR" },
  { code: "en", name: "English", locale: "en-GB" },
  { code: "de", name: "Deutsch", locale: "de-DE" },
  { code: "es", name: "Español", locale: "es-ES" },
];
const CODES = LANGS.map((l) => l.code);

function detect() {
  try {
    const saved = localStorage.getItem("kale.lang");
    if (CODES.includes(saved)) return saved;
  } catch { /* yok */ }
  for (const l of navigator.languages || [navigator.language || "tr"]) {
    const c = String(l).slice(0, 2).toLowerCase();
    if (CODES.includes(c)) return c;
  }
  return "en";
}

export const LANG = detect();
export const LOCALE = LANGS.find((l) => l.code === LANG).locale;

export function setLang(code) {
  try { localStorage.setItem("kale.lang", code); } catch { /* yok */ }
  location.reload();
}

const norm = (s) => s.replace(/\s+/g, " ").trim();
const exact = new Map();
const patterns = []; // [regex, çeviri, değişken adları]

async function load() {
  if (LANG === "tr") return;
  try {
    const res = await fetch(new URL(`i18n/${LANG}.json`, import.meta.url));
    const dict = await res.json();
    for (const [src, dst] of Object.entries(dict)) {
      if (src.startsWith("_")) continue; // açıklama satırları
      const key = norm(src);
      if (/\{\w+\}/.test(key)) {
        const names = [];
        const rx = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\\\{(\w+)\\\}/g, (_, n) => { names.push(n); return "(.+?)"; });
        patterns.push([new RegExp("^" + rx + "$", "s"), dst, names, key.length]);
      } else {
        exact.set(key, dst);
      }
    }
    patterns.sort((a, b) => b[3] - a[3]); // önce daha özel (uzun) kalıplar
  } catch (e) {
    console.warn("Çeviri sözlüğü yüklenemedi:", e);
  }
}

/** Bir Türkçe metni seçili dile çevirir; bulunamazsa olduğu gibi döner. */
export function tr(text, depth = 0) {
  if (LANG === "tr" || text == null) return text;
  const s = String(text);
  const key = norm(s);
  if (!key) return s;
  const lead = s.match(/^\s*/)[0], trail = s.match(/\s*$/)[0];
  const fix = (out) => (/^[.,;:!?)]/.test(out) ? "" : lead) + out + trail; // "im Haus ." → "im Haus."
  if (exact.has(key)) return fix(exact.get(key));
  if (depth > 2) return s;
  for (const [rx, dst, names] of patterns) {
    const m = key.match(rx);
    if (m) {
      let out = dst;
      names.forEach((n, i) => { out = out.split(`{${n}}`).join(tr(m[i + 1], depth + 1)); });
      return fix(out);
    }
  }
  return s;
}

/** Kodda: t("Kaydedildi") veya t("{n} kişi okudu", { n: 3 }) */
export function t(src, vars) {
  let out = tr(src);
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v));
  return out;
}

// ---------------------------------------------------------------------------
// Sayfadaki metinleri çevirme
// ---------------------------------------------------------------------------
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE", "svg", "SVG"]);
const INLINE = new Set(["B", "STRONG", "EM", "I", "U", "A", "SPAN", "BR", "SMALL", "BDI", "MARK"]);
const ATTRS = ["placeholder", "aria-label", "title", "alt"];
const done = new WeakMap(); // çevrilmiş metin düğümü -> çevirisi (tekrar çevirmemek için)

// Sayfadan çıkmış düğüm (el null) de "atla" sayılır: hızlı değişen metinlerde gözlemci geç kalabilir.
const blocked = (el) => !el || (el.closest && !!el.closest('[translate="no"], script, style, svg'));

function isMixed(el) {
  let text = false, inline = false;
  for (const n of el.childNodes) {
    if (n.nodeType === 3 && n.nodeValue.trim()) text = true;
    else if (n.nodeType === 1) {
      if (!INLINE.has(n.tagName) || n.getAttribute("translate") === "no") return false;
      if (n.textContent.trim() || n.tagName === "BR") inline = true;
    }
  }
  return text && inline;
}

function translateAttrs(el) {
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(v)) {
      const t2 = tr(v);
      if (t2 !== v) el.setAttribute(a, t2);
    }
  }
}

function translateText(node) {
  const v = node.nodeValue;
  if (!v.trim() || done.get(node) === v) return;
  const t2 = tr(v);
  done.set(node, t2);
  if (t2 !== v) node.nodeValue = t2;
}

export function translateDom(root) {
  if (LANG === "tr" || !root) return;
  if (root.nodeType === 3) { if (!blocked(root.parentElement)) translateText(root); return; }
  if (root.nodeType !== 1 || blocked(root)) return;
  translateAttrs(root); // metin alanlarının örnek yazısı (placeholder) dahil
  if (SKIP.has(root.tagName)) return;
  if (isMixed(root)) {
    const key = norm(root.innerHTML);
    const t2 = tr(key);
    if (t2 !== key) { root.innerHTML = t2; return; }
  }
  for (const c of [...root.childNodes]) {
    if (c.nodeType === 3) translateText(c);
    else if (c.nodeType === 1 && c.getAttribute("translate") !== "no") translateDom(c);
  }
}

await load();

if (LANG !== "tr") {
  document.documentElement.lang = LANG;
  document.title = tr(document.title);
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.content = tr(meta.content);
  translateDom(document.body);
  // Sonradan eklenen / değişen her şey (paneller, pencereler, bildirimler, sayfa başlığı)
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === "attributes") { if (!blocked(m.target)) translateAttrs(m.target); continue; }
      if (m.type === "characterData") { if (!blocked(m.target.parentElement)) translateText(m.target); continue; }
      if (m.target === document.querySelector("title")) { const v = document.title, t2 = tr(v); if (t2 !== v) document.title = t2; continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 3) { if (!blocked(n.parentElement)) { const p = n.parentElement; if (p && isMixed(p)) translateDom(p); else translateText(n); } }
        else translateDom(n);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}

/** Dil seçici: verilen kaba bir <select> ekler. */
export function mountLangSwitcher(host) {
  if (!host) return;
  const wrap = document.createElement("label");
  wrap.className = "lang-switch";
  wrap.setAttribute("translate", "no");
  // Görünen yüz: küre + dil kodu (dar ekranlarda da sığar). Asıl seçim, üstüne serilmiş görünmez
  // yerel <select> ile yapılır: açılan listede dillerin tam adları, klavye ve ekran okuyucu desteği.
  const globe = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>';
  const chev = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m7 10 5 5 5-5"/></svg>';
  wrap.innerHTML = `<span class="sr-only">Dil / Language</span><span class="lang-face" aria-hidden="true">${globe}<b>${LANG.toUpperCase()}</b>${chev}</span><select aria-label="Dil / Language">${LANGS.map((l) => `<option value="${l.code}"${l.code === LANG ? " selected" : ""}>${l.name}</option>`).join("")}</select>`;
  wrap.querySelector("select").addEventListener("change", (e) => setLang(e.target.value));
  const theme = host.querySelector("[data-theme-toggle]");
  if (theme) theme.before(wrap); else host.prepend(wrap);
}
