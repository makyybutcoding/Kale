import { hydrateIcons, bindThemeButtons, mountLangSwitcher, LOCALE } from "./common.js";
import { tr } from "./i18n.js";

mountLangSwitcher(document.querySelector(".dl-tools"));
hydrateIcons();
bindThemeButtons();

// Sürüm bilgisi indir/surum.json'dan gelir; kurulum dosyası henüz yoksa düğme "Yakında" olur.
const btn = document.getElementById("dl-btn");
fetch("indir/surum.json", { cache: "no-store" })
  .then((r) => (r.ok ? r.json() : Promise.reject()))
  .then((s) => {
    const tarih = s.tarih ? new Date(s.tarih).toLocaleDateString(LOCALE, { dateStyle: "medium" }) : "";
    document.getElementById("dl-meta").textContent =
      `${tr("Sürüm")} ${s.surum} · ${String(s.boyut_mb).replace(".", LOCALE.startsWith("en") ? "." : ",")} MB · Windows 10/11 · 64 bit${tarih ? " · " + tarih : ""}`;
    if (s.sha256) {
      const h = document.getElementById("dl-hash");
      h.textContent = `SHA-256: ${s.sha256}`;
      h.hidden = false;
    }
  })
  .catch(() => {
    btn.removeAttribute("href");
    btn.removeAttribute("download");
    btn.classList.add("is-soon");
    btn.setAttribute("aria-disabled", "true");
    document.getElementById("dl-label").textContent = tr("Yakında");
    document.getElementById("dl-meta").textContent = tr("Kurulum dosyası hazırlanıyor.");
  });
