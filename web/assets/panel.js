import { api, hydrateIcons, bindThemeButtons, icon, esc, toast, copyText, setBusy, timeAgo, LOCALE, mountLangSwitcher } from "./common.js";
import {
  cryptoAvailable, loadDk, saveDk, forgetDk, fingerprint, inviteLink, parseInvite, encryptItem, decryptItem, nameKey,
} from "./crypto.js";

mountLangSwitcher(document.querySelector(".topbar"));
hydrateIcons();
bindThemeButtons();

const $ = (id) => document.getElementById(id);
const content = $("content");

const state = {
  me: null,
  dk: null,
  fp: "",
  items: [],          // çözülmüş içerikler
  undecryptable: 0,
  view: "genel",
  code: null,         // { code, period, remaining, fetchedAt }
  sessions: [],
  bans: [],
  vFilter: "Tümü",
  vSearch: "",
  showCode: true,
  msgs: [],           // çözülmüş mesajlar (konuşmalar ve yanıtlar)
  replyOpen: null,    // yanıt kutusu açık konuşma
  drafts: {},         // yazılmakta olan mesajlar (ekran yenilense de kaybolmasın)
};

const TITLES = {
  genel: "Genel bakış", duyuru: "Duyurular", toplanti: "Toplantılar", veri: "Şirket verileri",
  erisim: "Personel ve erişim", ayarlar: "Ayarlar", mesaj: "Mesajlar",
};
const KIND_LABEL = { duyuru: "Duyuru", toplanti: "Toplantı", veri: "Veri" };
const isOwner = () => state.me?.role === "owner";          // ana yönetici
const isManager = () => isOwner() || state.me?.role === "admin"; // ana yönetici veya yönetici
// Kullanıcının yazdığı içerik (başlık, metin, ad, şirket): çeviri katmanı buna dokunmaz
const uc = (x) => `<bdi translate="no">${esc(x)}</bdi>`; // "user content"
const ROLE_LABEL = { owner: "Ana yönetici", admin: "Yönetici", staff: "Personel" };
const initials = (s) => s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toLocaleUpperCase(LOCALE) || "?";

// ---------------------------------------------------------------------------
// Veri
// ---------------------------------------------------------------------------

async function loadItems() {
  const { items } = await api("/items");
  if (!state.dk) { state.items = []; state.undecryptable = items.length; return; }
  const out = [];
  let bad = 0;
  await Promise.all(items.map(async (it) => {
    try { out.push({ ...it, data: await decryptItem(state.dk, it) }); } catch { bad++; }
  }));
  out.sort((a, b) => b.created_at - a.created_at);
  state.items = out;
  state.undecryptable = bad;
}

const byKind = (k) => state.items.filter((i) => i.kind === k);

function meetingTime(m) {
  const d = new Date(`${m.data.date}T${m.data.time || "00:00"}`);
  return isNaN(d) ? null : d;
}
function meetings() {
  return byKind("toplanti")
    .map((m) => ({ ...m, at: meetingTime(m) }))
    .sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
}
function upcoming() {
  const now = Date.now();
  return meetings().filter((m) => m.at && m.at.getTime() + (Number(m.data.duration) || 60) * 60000 >= now);
}
const unread = () => isManager() ? [] : byKind("duyuru").filter((i) => !i.read_by_me);

// ---------------------------------------------------------------------------
// Biçimlendirme
// ---------------------------------------------------------------------------

const fmtDate = (d) => d.toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" });
const fmtTime = (d) => d.toLocaleTimeString(LOCALE, { hour: "2-digit", minute: "2-digit" });
const monthShort = (d) => d.toLocaleDateString(LOCALE, { month: "short" }).replace(".", "");

function relDay(d) {
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const that = new Date(d); that.setHours(0, 0, 0, 0);
  const diff = Math.round((that - today) / 86400000);
  if (diff === 0) return "Bugün";
  if (diff === 1) return "Yarın";
  if (diff === -1) return "Dün";
  return fmtDate(d);
}

function emptyState(ic, title, text, action) {
  return `<div class="empty"><div class="ei">${icon(ic)}</div><h4>${esc(title)}</h4><p>${esc(text)}</p>${
    action && isManager() ? `<button class="btn btn-primary btn-sm" data-compose="${action}">${icon("plus")}Oluştur</button>` : ""}</div>`;
}

// Yöneticiler için her öğenin üstünde doğrudan "Sil" düğmesi
function withDelete(html, it) {
  if (!isManager()) return html;
  return `<div class="entry-wrap">${html}<button class="entry-del" data-action="delete" data-id="${it.id}" aria-label="${esc(it.data.title)} öğesini sil" title="Sil">${icon("trash")}</button></div>`;
}

function announcementEntry(a) {
  const imp = a.data.important;
  return withDelete(`<button class="entry ${!isManager() && !a.read_by_me ? "unread" : ""}" data-open="${a.id}">
    <span class="ei ${imp ? "warn" : ""}">${icon("megaphone")}</span>
    <span class="body">
      <h4>${uc(a.data.title)} ${imp ? '<span class="tag tag-warn">Önemli</span>' : ""}</h4>
      <p>${uc(a.data.body)}</p>
      <span class="meta">
        <span>${icon("clock")}${esc(timeAgo(a.created_at))}</span>
        <span>${icon("users")}${uc(a.author)}</span>
        ${isManager() ? `<span>${icon("eye")}${a.reads} kişi okudu</span>` : ""}
      </span>
    </span>
  </button>`, a);
}

function meetingEntry(m) {
  const at = m.at;
  const past = at && at.getTime() + (Number(m.data.duration) || 60) * 60000 < Date.now();
  return withDelete(`<button class="entry ${past ? "past" : ""}" data-open="${m.id}">
    <span class="date-tile"><small>${at ? esc(monthShort(at)) : "—"}</small><b>${at ? at.getDate() : "?"}</b></span>
    <span class="body">
      <h4>${uc(m.data.title)} ${!past && at && relDay(at) === "Bugün" ? '<span class="tag tag-accent"><span class="dot"></span>Bugün</span>' : ""}${past ? '<span class="tag">Geçti</span>' : ""}</h4>
      <span class="meta">
        ${at ? `<span>${icon("calendar")}${esc(relDay(at))}</span><span>${icon("clock")}${esc(fmtTime(at))} · ${esc(m.data.duration || 60)} dk</span>` : ""}
        ${m.data.location ? `<span>${icon("pin")}${uc(m.data.location)}</span>` : ""}
      </span>
      ${m.data.agenda ? `<p>${uc(m.data.agenda)}</p>` : ""}
    </span>
  </button>`, m);
}

function recordCard(r) {
  return withDelete(`<button class="card record" data-open="${r.id}">
    <span class="tag tag-brand">${r.data.category ? uc(r.data.category) : "Genel"}</span>
    <h4>${uc(r.data.title)}</h4>
    <p>${uc(r.data.body)}</p>
    <span class="meta"><span>${esc(timeAgo(r.created_at))}</span><span>${icon("lock", "")}</span></span>
  </button>`, r);
}

// ---------------------------------------------------------------------------
// Görünümler
// ---------------------------------------------------------------------------

function noKeyView() {
  return `<div class="card lockout">
    <div class="ei">${icon("key")}</div>
    <h2>Bu cihazda şifreleme anahtarı yok</h2>
    <p>${isOwner()
      ? "Anahtarınızı yeniden açmak için çıkış yapıp yönetici parolanızla tekrar giriş yapın."
      : "İçerikleri okuyabilmek için yöneticinizin gönderdiği davet bağlantısını bu cihazda bir kez açın ya da aşağıya yapıştırın."}</p>
    ${isOwner() ? `<button class="btn btn-primary" data-action="logout">${icon("logout")}Yeniden giriş yap</button>` : `
    <form id="key-form">
      <input class="input" id="key-input" placeholder="Davet bağlantısını yapıştırın" autocomplete="off">
      <button class="btn btn-primary" type="submit">${icon("key")}Anahtarı ekle</button>
    </form>`}
    ${state.undecryptable ? `<p class="hint">${state.undecryptable} şifreli içerik sizi bekliyor.</p>` : ""}
  </div>`;
}

function keyMismatchBanner() {
  if (!state.dk || !state.undecryptable) return "";
  return `<div class="alert alert-warn" style="margin-bottom:18px">${icon("alert")}<div><b>${state.undecryptable} içerik çözülemedi.</b> Cihazınızdaki anahtar şirketin güncel anahtarıyla eşleşmiyor olabilir. Yöneticinizden yeni davet bağlantısı isteyin.</div></div>`;
}

function codeCard() {
  const c = state.code;
  const digits = c ? c.code.split("") : ["•", "•", "•", "•", "•", "•"];
  return `<section class="card code-card">
    <div class="code-top">
      <div><h3>Şu anki şirket şifresi</h3><p class="subtle" style="font-size:13px">Personelinizle paylaşın · ${c ? c.period / 60 : "…"} dakikada bir yenilenir</p></div>
      <span class="tag tag-accent"><span class="dot"></span>Aktif</span>
    </div>
    <div class="code-row">
      <div class="code-digits ${state.showCode ? "" : "hidden-code"}" id="code-digits">${digits.map((d) => `<span>${esc(d)}</span>`).join("")}</div>
      <div class="ring" aria-label="Kalan süre">
        <svg viewBox="0 0 74 74"><circle class="bg" cx="37" cy="37" r="31"/><circle class="fg" id="ring-fg" cx="37" cy="37" r="31" stroke-dasharray="194.8" stroke-dashoffset="0"/></svg>
        <span class="t"><span id="ring-t">--:--</span><small>kaldı</small></span>
      </div>
    </div>
    <div class="code-actions">
      <button class="btn btn-sm" data-action="copy-code">${icon("copy")}Kopyala</button>
      <button class="btn btn-sm btn-ghost" data-action="toggle-code">${icon(state.showCode ? "eyeOff" : "eye")}${state.showCode ? "Gizle" : "Göster"}</button>
      <button class="btn btn-sm btn-ghost" data-action="rotate">${icon("refresh")}Şimdi yenile</button>
    </div>
  </section>`;
}

function inviteCard() {
  return `<section class="card invite">
    <div class="panel-title" style="margin:0"><h3>${icon("link")}Davet bağlantısı</h3><span class="tag">${icon("lock")}Anahtar içerir</span></div>
    <p class="muted" style="font-size:14px">Personel bu bağlantıyı her cihazda <b>bir kez</b> açar. Anahtar "#" sonrasında taşınır ve sunucuya hiç gönderilmez. Yalnızca güvendiğiniz kişilerle paylaşın.</p>
    <div class="invite-link"><code class="blur" id="invite-code">${esc(state.dk ? inviteLink(state.me.company, state.dk) : "")}</code>
      <button class="btn btn-sm btn-primary" data-action="copy-invite">${icon("copy")}Kopyala</button></div>
    <div class="fp">${icon("shield")}Anahtar parmak izi <b>${esc(state.fp)}</b></div>
  </section>`;
}

function viewGenel() {
  if (!state.dk) return noKeyView();
  const ann = byKind("duyuru").slice(0, 4);
  const up = upcoming().slice(0, 4);
  const annList = ann.length ? `<div class="list">${ann.map(announcementEntry).join("")}</div>`
    : emptyState("megaphone", "Henüz duyuru yok", isManager() ? "İlk duyurunuzu yayınlayın; personeliniz panelinde görsün." : "Yeni duyurular burada görünecek.", "duyuru");
  const meetList = up.length ? `<div class="list">${up.map(meetingEntry).join("")}</div>`
    : emptyState("calendar", "Yaklaşan toplantı yok", isManager() ? "Bir toplantı planlayın." : "Planlanan toplantılar burada görünecek.", "toplanti");

  if (isManager()) {
    return `${keyMismatchBanner()}
    <div class="grid grid-hero">${codeCard()}${inviteCard()}</div>
    <div class="grid grid-4" style="margin-top:18px">
      <button type="button" class="card stat" data-go="duyuru"><span class="si">${icon("megaphone")}</span><div><b>${byKind("duyuru").length}</b><span>Duyuru</span></div></button>
      <button type="button" class="card stat" data-go="toplanti"><span class="si teal">${icon("calendar")}</span><div><b>${upcoming().length}</b><span>Yaklaşan toplantı</span></div></button>
      <button type="button" class="card stat" data-go="mesaj"><span class="si violet">${icon("chat")}</span><div><b>${unreadMsgs()}</b><span>Okunmamış mesaj</span></div></button>
      <button type="button" class="card stat" data-go="erisim"><span class="si amber">${icon("users")}</span><div><b>${state.sessions.length}</b><span>Kanaldaki kişi</span></div></button>
    </div>
    <div class="grid grid-2" style="margin-top:28px">
      <section><div class="panel-title"><h3>${icon("megaphone")}Son duyurular</h3><button class="link-btn" data-go="duyuru">Tümü</button></div>${annList}</section>
      <section><div class="panel-title"><h3>${icon("calendar")}Yaklaşan toplantılar</h3><button class="link-btn" data-go="toplanti">Tümü</button></div>${meetList}</section>
    </div>`;
  }

  const u = unread().length;
  const next = up[0];
  const hour = new Date().getHours();
  const greet = hour < 6 ? "İyi geceler" : hour < 12 ? "Günaydın" : hour < 18 ? "İyi günler" : "İyi akşamlar";
  return `${keyMismatchBanner()}
  <section class="card welcome">
    <h2>${greet}, ${uc(state.me.display_name.split(" ")[0])}</h2>
    <p>${esc(state.me.company)} şirket kanalındasınız.</p>
    <div class="tags">
      <span class="tag ${u ? "tag-brand" : ""}">${icon("megaphone")}${u ? `${u} okunmamış duyuru` : "Tüm duyurular okundu"}</span>
      ${next ? `<span class="tag tag-accent">${icon("calendar")}Sıradaki: ${esc(relDay(next.at))} ${esc(fmtTime(next.at))}</span>` : ""}
      ${unreadMsgs() ? `<button type="button" class="tag tag-brand tag-btn" data-go="mesaj">${icon("chat")}${unreadMsgs()} yeni mesaj</button>` : ""}
      <span class="tag">${icon("lock")}Uçtan uca şifreli</span>
    </div>
  </section>
  <div class="grid grid-2" style="margin-top:28px">
    <section><div class="panel-title"><h3>${icon("megaphone")}Son duyurular</h3><button class="link-btn" data-go="duyuru">Tümü</button></div>${annList}</section>
    <section><div class="panel-title"><h3>${icon("calendar")}Yaklaşan toplantılar</h3><button class="link-btn" data-go="toplanti">Tümü</button></div>${meetList}</section>
  </div>`;
}

function viewDuyuru() {
  if (!state.dk) return noKeyView();
  const list = byKind("duyuru");
  return `${keyMismatchBanner()}
  <div class="page-head"><div><h2>Duyurular</h2><p>${isManager() ? "Personelinize şifreli duyurular gönderin, kimlerin okuduğunu görün." : "Şirketinizden gelen tüm duyurular."}</p></div>
  ${isManager() ? `<button class="btn btn-primary" data-compose="duyuru">${icon("plus")}Yeni duyuru</button>` : ""}</div>
  ${list.length ? `<div class="list">${list.map(announcementEntry).join("")}</div>` : emptyState("megaphone", "Henüz duyuru yok", isManager() ? "İlk duyurunuzu yayınlayın." : "Yeni duyurular burada görünecek.", "duyuru")}`;
}

function viewToplanti() {
  if (!state.dk) return noKeyView();
  const all = meetings();
  const up = upcoming();
  const upIds = new Set(up.map((m) => m.id));
  const past = all.filter((m) => !upIds.has(m.id)).reverse();
  return `${keyMismatchBanner()}
  <div class="page-head"><div><h2>Toplantılar</h2><p>Yaklaşan ve geçmiş toplantılar, tarih sırasıyla.</p></div>
  ${isManager() ? `<button class="btn btn-primary" data-compose="toplanti">${icon("plus")}Toplantı planla</button>` : ""}</div>
  ${up.length ? `<div class="list">${up.map(meetingEntry).join("")}</div>` : emptyState("calendar", "Yaklaşan toplantı yok", isManager() ? "Tarih, saat ve yer belirleyerek bir toplantı planlayın." : "Planlanan toplantılar burada görünecek.", "toplanti")}
  ${past.length ? `<div class="section-title" style="margin-top:32px">Geçmiş toplantılar</div><div class="list">${past.slice(0, 20).map(meetingEntry).join("")}</div>` : ""}`;
}

function viewVeri() {
  if (!state.dk) return noKeyView();
  const all = byKind("veri");
  const cats = ["Tümü", ...new Set(all.map((r) => r.data.category || "Genel"))];
  if (!cats.includes(state.vFilter)) state.vFilter = "Tümü";
  // Arama esnek: büyük/küçük harf ve Türkçe karakterler fark etmez ("ILETISIM" → "İletişim")
  const TR = { ş: "s", ç: "c", ğ: "g", ö: "o", ü: "u" };
  const fold = (x) => String(x || "").replace(/[İIı]/g, "i").toLowerCase().replace(/[şçğöü]/g, (c) => TR[c]);
  const q = fold(state.vSearch.trim());
  const list = all.filter((r) =>
    (state.vFilter === "Tümü" || (r.data.category || "Genel") === state.vFilter) &&
    (!q || fold(`${r.data.title} ${r.data.body} ${r.data.category || "Genel"}`).includes(q))
  );
  return `${keyMismatchBanner()}
  <div class="page-head"><div><h2>Şirket verileri</h2><p>Prosedürler, iletişim bilgileri, rakamlar — şifreli bilgi bankası.</p></div>
  ${isManager() ? `<button class="btn btn-primary" data-compose="veri">${icon("plus")}Yeni kayıt</button>` : ""}</div>
  ${all.length ? `<div class="toolbar">
      <label class="search">${icon("search")}<input class="input" id="v-search" placeholder="Kayıtlarda ara" value="${esc(state.vSearch)}" aria-label="Kayıtlarda ara"></label>
      <div class="chips">${cats.map((c) => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${c === state.vFilter}">${esc(c)}</button>`).join("")}</div>
    </div>
    ${list.length ? `<div class="records">${list.map(recordCard).join("")}</div>` : emptyState("search", "Sonuç bulunamadı", "Farklı bir arama veya kategori deneyin.")}`
    : emptyState("database", "Henüz kayıt yok", isManager() ? "Şirket prosedürleri, telefon rehberi veya önemli bilgileri ekleyin." : "Paylaşılan şirket verileri burada görünecek.", "veri")}`;
}

function sessionActions(s) {
  if (s.me) return '<span class="subtle">Siz</span>';
  const btns = [];
  if (isOwner()) {
    btns.push(s.role === "admin"
      ? `<button class="btn btn-sm btn-ghost" data-action="demote" data-sid="${s.id}" data-name="${esc(s.display_name)}">Yetkiyi al</button>`
      : `<button class="btn btn-sm" data-action="promote" data-sid="${s.id}" data-name="${esc(s.display_name)}">${icon("shield")}Yönetici yap</button>`);
  }
  if (s.role === "staff" || isOwner()) {
    btns.push(`<button class="btn btn-sm btn-ghost" data-action="kick" data-sid="${s.id}" data-name="${esc(s.display_name)}" aria-label="${esc(s.display_name)} adlı kişiyi çıkar">${icon("logout")}Çıkar</button>`);
    btns.push(`<button class="btn btn-sm btn-danger" data-action="ban" data-sid="${s.id}" data-name="${esc(s.display_name)}" aria-label="${esc(s.display_name)} adlı kişiyi engelle">${icon("lock")}Engelle</button>`);
  }
  return `<div class="row-actions">${btns.join("")}</div>`;
}

function leakCard() {
  return `<section class="card leak"><div><h3>${icon("alert")}Şifre sızdı mı?</h3>
    <p class="muted">Şirket şifresi anında değişir ve ${isOwner() ? "sizin dışınızdaki herkes (yöneticiler dahil)" : "tüm personel"} kanaldan çıkarılır. Yeni şifreyi yalnızca güvendiğiniz kişilere verin.</p></div>
    <button class="btn btn-danger" data-action="lockdown">${icon("refresh")}Şifreyi değiştir, herkesi çıkar</button></section>`;
}

function viewErisim() {
  const staffCount = state.sessions.filter((s) => s.role === "staff").length;
  const admins = state.sessions.filter((s) => s.role === "admin").length;
  const rows = state.sessions.map((s) => `<tr>
    <td><span class="who"><span class="av ${s.role === "admin" ? "admin" : ""}">${esc(initials(s.display_name))}</span>${uc(s.display_name)}</span></td>
    <td>${s.role === "admin" ? `<span class="tag tag-brand">${icon("shield")}Yönetici</span>` : '<span class="tag">Personel</span>'}</td>
    <td>${Date.now() / 1000 - s.last_seen < 300 ? '<span class="tag tag-accent"><span class="dot"></span>Çevrimiçi</span>' : `<span class="muted">${esc(timeAgo(s.last_seen))}</span>`}</td>
    <td>${sessionActions(s)}</td>
  </tr>`).join("");
  return `<div class="page-head"><div><h2>Personel ve erişim</h2><p>Kanalda oturumu açık olan kişiler. Şifre 30 dakikada bir değişse de giriş yapmış kişiler kanalda kalır (personel 12 saat, yöneticiler kullandıkça).</p></div>
    <button class="btn btn-danger" data-action="revoke" ${staffCount ? "" : "disabled"}>${icon("logout")}Tüm personeli çıkar</button></div>
  <div class="grid grid-hero">${codeCard()}${inviteCard()}</div>
  ${leakCard()}
  ${isOwner() ? `<div class="alert alert-brand" style="margin-top:24px">${icon("shield")}<div><b>Yönetici atamak için:</b> kişi önce şirket şifresiyle kanala girsin, sonra listede adının yanındaki <b>Yönetici yap</b>'a basın. Yönetici duyuru, toplantı ve veri ekleyip silebilir; şirket şifresini görür. Yetki o kişinin cihazına verilir.</div></div>` : ""}
  <div class="section-title" style="margin-top:28px">Aktif oturumlar (${state.sessions.length}${admins ? ` · ${admins} yönetici` : ""})</div>
  ${state.sessions.length ? `<div class="card table-card"><table class="people"><thead><tr><th>Kişi</th><th>Rol</th><th>Son görülme</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
    : emptyState("users", "Şu an kanalda kimse yok", "Personeliniz şirket şifresiyle giriş yaptığında burada görünecek.")}
  ${bansSection()}`;
}

function viewAyarlar() {
  const m = state.me;
  const trialDays = Math.max(0, Math.ceil((m.trial_until - Date.now() / 1000) / 86400));
  return `<div class="page-head"><div><h2>Ayarlar</h2><p>Şirket şifresi, güvenlik ve abonelik.</p></div></div>
  <div class="section-title">Şirket şifresi</div>
  <div class="card settings-card">
    <div class="setting"><div><h4>Yenilenme sıklığı</h4><p>6 haneli şirket şifresinin ne sıklıkla değişeceği.</p></div>
      <div class="segmented" role="tablist">
        <button type="button" data-period="1800" aria-selected="${m.period === 1800}">30 dakika</button>
        <button type="button" data-period="3600" aria-selected="${m.period === 3600}">1 saat</button>
      </div></div>
    <div class="setting"><div><h4>Şifreyi hemen değiştir</h4><p>Şifrenin sızdığını düşünüyorsanız kullanın. Mevcut şifre anında geçersiz olur; açık oturumlar etkilenmez.</p></div>
      <button class="btn btn-ghost" data-action="rotate">${icon("refresh")}Şimdi yenile</button></div>
  </div>
  <div class="section-title">Güvenlik</div>
  <div class="card settings-card">
    <div class="setting"><div><h4>Şifre sızdı</h4><p>Şifreyi anında değiştirir ve sizin dışınızdaki herkesi (yöneticiler dahil) kanaldan çıkarır.</p></div>
      <button class="btn btn-danger" data-action="lockdown">${icon("refresh")}Değiştir ve herkesi çıkar</button></div>
    <div class="setting"><div><h4>Tüm personeli çıkar</h4><p>Personelin yeniden şirket şifresiyle girmesi gerekir. Yöneticiler etkilenmez.</p></div>
      <button class="btn btn-danger" data-action="revoke">${icon("logout")}Oturumları kapat</button></div>
    <div class="setting"><div><h4>Anahtar parmak izi</h4><p>Personelinizin cihazındaki parmak iziyle aynı olmalıdır.</p></div>
      <span class="tag mono">${esc(state.fp || "—")}</span></div>
  </div>
  <div class="section-title">Abonelik</div>
  <div class="card settings-card">
    <div class="setting"><div><h4>${m.plan === "yillik" ? "Yıllık plan · ₺399 / yıl" : "Aylık plan · ₺49 / ay"}</h4><p>Sınırsız personel, tüm özellikler dahil.</p></div>
      <span class="tag ${trialDays ? "tag-brand" : "tag-warn"}">${trialDays ? `Deneme: ${trialDays} gün kaldı` : "Deneme sona erdi"}</span></div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Mesajlar: herkes yazar ve yanıtlar; uçtan uca şifreli
// ---------------------------------------------------------------------------

const MSG_MAX = 4000;
const seenKey = () => "kale.msgSeen." + nameKey(state.me.company);
const getSeen = () => { try { return Number(localStorage.getItem(seenKey())) || 0; } catch { return 0; } };
const setSeen = (id) => { try { localStorage.setItem(seenKey(), String(id)); } catch { /* yok */ } };

async function loadMessages() {
  if (!state.dk) { state.msgs = []; return; }
  const { messages } = await api("/messages");
  const out = [];
  await Promise.all(messages.map(async (m) => {
    try { out.push({ ...m, text: (await decryptItem(state.dk, { ...m, kind: "mesaj" })).text }); } catch { /* çözülemeyen atlanır */ }
  }));
  out.sort((a, b) => a.id - b.id);
  state.msgs = out;
}

function unreadMsgs() {
  const seen = getSeen();
  return state.msgs.filter((m) => !m.mine && m.id > seen).length;
}

function threads() {
  const roots = state.msgs.filter((m) => !m.parent_id).map((r) => ({ ...r, replies: state.msgs.filter((x) => x.parent_id === r.id) }));
  const last = (t) => Math.max(t.id, ...t.replies.map((x) => x.id));
  return roots.sort((a, b) => last(b) - last(a));
}

function msgRow(m, isReply) {
  const role = m.author_role === "owner" || m.author_role === "admin" ? `<span class="tag tag-brand">${ROLE_LABEL[m.author_role]}</span>` : "";
  const canDel = m.mine || isManager();
  return `<div class="msg ${isReply ? "reply" : ""} ${m.mine ? "mine" : ""}">
    <span class="av">${esc(initials(m.author))}</span>
    <div class="msg-body">
      <div class="msg-head"><b>${uc(m.author)}</b>${role}<span class="subtle">${esc(timeAgo(m.created_at))}</span>
        ${canDel ? `<button class="msg-del" data-action="msg-del" data-mid="${m.id}" aria-label="Mesajı sil" title="Sil">${icon("trash")}</button>` : ""}</div>
      <p class="msg-text">${uc(m.text)}</p>
    </div>
  </div>`;
}

function composer(parentId) {
  const key = parentId ? "r" + parentId : "new";
  return `<div class="composer ${parentId ? "small" : ""}">
    <textarea class="textarea" data-draft="${key}" maxlength="${MSG_MAX}" rows="${parentId ? 2 : 3}" placeholder="${parentId ? "Yanıtınızı yazın…" : "Herkese bir mesaj yazın…"}" aria-label="${parentId ? "Yanıt" : "Yeni mesaj"}">${esc(state.drafts[key] || "")}</textarea>
    <div class="composer-foot"><span class="e2e-note">${icon("lock")}Uçtan uca şifreli</span>
      <span class="subtle kbd-hint">Ctrl + Enter</span>
      <button class="btn btn-primary btn-sm" data-action="msg-send" data-parent="${parentId || ""}">${icon("arrow")}${parentId ? "Yanıtla" : "Gönder"}</button></div>
  </div>`;
}

function viewMesaj() {
  if (!state.dk) return noKeyView();
  const list = threads();
  // Bu ekran açıkken gelen mesajlar okunmuş sayılır
  const maxId = state.msgs.reduce((a, m) => Math.max(a, m.id), 0);
  if (maxId > getSeen()) setSeen(maxId);
  const items = list.map((t) => `<article class="card thread">
      ${msgRow(t, false)}
      ${t.replies.length ? `<div class="replies">${t.replies.map((r) => msgRow(r, true)).join("")}</div>` : ""}
      ${state.replyOpen === t.id ? composer(t.id)
        : `<button class="link-btn reply-btn" data-action="msg-reply" data-mid="${t.id}">${icon("chat")}${t.replies.length ? `Yanıtla · ${t.replies.length} yanıt` : "Yanıtla"}</button>`}
    </article>`).join("");
  return `<div class="page-head"><div><h2>Mesajlar</h2><p>Şirket içi konuşmalar. Herkes yazabilir ve yanıtlayabilir; mesajlar uçtan uca şifreli.</p></div></div>
    <div class="card composer-card">${composer(null)}</div>
    <div class="threads">${items || emptyState("chat", "Henüz mesaj yok", "İlk mesajı siz yazın; ekipteki herkes görüp yanıtlayabilir.")}</div>`;
}

async function sendMessage(parentId) {
  const key = parentId ? "r" + parentId : "new";
  const ta = document.querySelector(`[data-draft="${key}"]`);
  const text = (ta ? ta.value : state.drafts[key] || "").trim();
  if (!text) { toast("Lütfen bir mesaj yazın.", "err"); ta?.focus(); return; }
  if (text.length > MSG_MAX) { toast("Mesaj çok uzun.", "err"); return; }
  const payload = await encryptItem(state.dk, "mesaj", { text });
  await api("/messages", { method: "POST", body: { iv: payload.iv, ct: payload.ct, parent_id: parentId ? Number(parentId) : null } });
  delete state.drafts[key];
  if (parentId) state.replyOpen = Number(parentId);
  await loadMessages();
  render();
  const again = document.querySelector(`[data-draft="${key}"]`);
  if (again && parentId) again.focus();
}

const VIEWS = { genel: viewGenel, duyuru: viewDuyuru, toplanti: viewToplanti, veri: viewVeri, mesaj: viewMesaj, erisim: viewErisim, ayarlar: viewAyarlar };

function render() {
  if ((state.view === "erisim" && !isManager()) || (state.view === "ayarlar" && !isOwner())) state.view = "genel";
  document.querySelectorAll("[data-view]").forEach((b) => { if (b.dataset.view === state.view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); });
  $("view-title").textContent = TITLES[state.view];
  // Üstteki "Yeni" düğmesi bulunulan bölüme göre adlanır (sayfadaki aynı düğme masaüstünde gizlidir)
  const NEW_LABEL = { duyuru: "Yeni duyuru", toplanti: "Toplantı planla", veri: "Yeni kayıt" };
  const nl = $("new-btn").querySelector(".lbl");
  if (nl) nl.textContent = NEW_LABEL[state.view] || "Yeni oluştur";
  document.title = `${TITLES[state.view]} — ${state.me.company} · Kale`;
  const u = unread().length;
  document.querySelectorAll(".js-unread").forEach((el) => { el.hidden = !u; el.textContent = u; });
  const um = state.view === "mesaj" ? 0 : unreadMsgs();
  document.querySelectorAll(".js-msg-unread").forEach((el) => { el.hidden = !um; el.textContent = um > 99 ? "99+" : um; });
  content.innerHTML = `<div class="view">${VIEWS[state.view]()}</div>`;
  paintCountdown();
}

function go(view) {
  state.view = view;
  history.replaceState(null, "", "#" + view);
  $("app").classList.remove("menu-open");
  render();
  scrollTo({ top: 0 });
}

// ---------------------------------------------------------------------------
// Şirket şifresi (yönetici)
// ---------------------------------------------------------------------------

async function refreshCode(animate) {
  try {
    const c = await api("/code");
    const changed = state.code && state.code.code !== c.code;
    state.code = { ...c, fetchedAt: Date.now() };
    const el = $("code-digits");
    if (el) {
      el.innerHTML = c.code.split("").map((d) => `<span>${d}</span>`).join("");
      if (changed || animate) { el.classList.remove("flip"); void el.offsetWidth; el.classList.add("flip"); }
    }
    paintCountdown();
  } catch { /* sessizce yeniden denenecek */ }
}

function remaining() {
  if (!state.code) return 0;
  return Math.max(0, state.code.remaining - Math.floor((Date.now() - state.code.fetchedAt) / 1000));
}

function paintCountdown() {
  const t = $("ring-t");
  if (!t || !state.code) return;
  const r = remaining();
  t.textContent = `${String(Math.floor(r / 60)).padStart(2, "0")}:${String(r % 60).padStart(2, "0")}`;
  const fg = $("ring-fg");
  if (fg) fg.setAttribute("stroke-dashoffset", String(194.8 * (1 - r / state.code.period)));
}

setInterval(() => {
  if (!isManager() || !state.code) return;
  if (remaining() <= 0) refreshCode(true);
  else paintCountdown();
}, 1000);

// ---------------------------------------------------------------------------
// Oluşturma penceresi
// ---------------------------------------------------------------------------

let composeKind = "duyuru";
const FIELDS = {
  duyuru: () => `
    <div class="field"><label class="label" for="f-title">Başlık</label><input class="input" id="f-title" maxlength="140" required placeholder="ör. Cuma günü ofis erken kapanıyor"></div>
    <div class="field"><label class="label" for="f-body">Duyuru metni</label><textarea class="textarea" id="f-body" maxlength="20000" required placeholder="Personelinize iletmek istediğiniz mesaj…"></textarea></div>
    <label class="check"><input type="checkbox" id="f-imp"> Önemli olarak işaretle</label>`,
  toplanti: () => {
    const d = new Date(Date.now() + 86400000);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return `
    <div class="field"><label class="label" for="f-title">Toplantı adı</label><input class="input" id="f-title" maxlength="140" required placeholder="ör. Çeyrek değerlendirme"></div>
    <div class="row-2" style="margin-top:16px">
      <div class="field"><label class="label" for="f-date">Tarih</label><input class="input" id="f-date" type="date" required value="${iso}"></div>
      <div class="field"><label class="label" for="f-time">Saat</label><input class="input" id="f-time" type="time" required value="10:00"></div>
    </div>
    <div class="row-2" style="margin-top:16px">
      <div class="field"><label class="label" for="f-dur">Süre</label>
        <select class="select input" id="f-dur"><option value="15">15 dakika</option><option value="30">30 dakika</option><option value="45">45 dakika</option><option value="60" selected>1 saat</option><option value="90">1,5 saat</option><option value="120">2 saat</option><option value="240">Yarım gün</option></select></div>
      <div class="field"><label class="label" for="f-loc">Yer</label><input class="input" id="f-loc" maxlength="140" placeholder="ör. Büyük salon / Online"></div>
    </div>
    <div class="field"><label class="label" for="f-agenda">Gündem <span class="subtle">isteğe bağlı</span></label><textarea class="textarea" id="f-agenda" maxlength="10000" placeholder="Konuşulacak başlıklar…"></textarea></div>`;
  },
  veri: () => {
    const cats = [...new Set(byKind("veri").map((r) => r.data.category).filter(Boolean))];
    return `
    <div class="row-2">
      <div class="field"><label class="label" for="f-title">Başlık</label><input class="input" id="f-title" maxlength="140" required placeholder="ör. Acil durum telefonları"></div>
      <div class="field"><label class="label" for="f-cat">Kategori</label><input class="input" id="f-cat" maxlength="40" list="cat-list" placeholder="ör. Prosedürler"><datalist id="cat-list">${["Prosedürler", "İletişim", "Finans", "İK", ...cats].filter((v, i, a) => a.indexOf(v) === i).map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>
    </div>
    <div class="field"><label class="label" for="f-body">İçerik</label><textarea class="textarea" id="f-body" maxlength="50000" required placeholder="Kaydetmek istediğiniz bilgi…"></textarea></div>`;
  },
};

function setComposeKind(kind) {
  composeKind = kind;
  document.querySelectorAll("#compose-kind button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.kind === kind)));
  $("compose-title").textContent = { duyuru: "Yeni duyuru", toplanti: "Toplantı planla", veri: "Yeni veri kaydı" }[kind];
  $("compose-fields").innerHTML = FIELDS[kind]();
  $("compose-error").hidden = true;
  // Başlığa odaklan — ama kullanıcı bu arada başka bir alana geçtiyse odağı geri çalma
  // (tarayıcı yoğunken zamanlayıcı geç tetiklenir; yazılan metin yanlış alana gitmesin)
  setTimeout(() => {
    const ae = document.activeElement;
    if (ae && ae.closest && ae.closest("#compose-fields") && ae.id !== "f-title") return;
    $("f-title")?.focus();
  }, 30);
}

function openCompose(kind) {
  if (!state.dk) return toast("Önce şifreleme anahtarı gerekli.", "err");
  setComposeKind(kind || (["duyuru", "toplanti", "veri"].includes(state.view) ? state.view : "duyuru"));
  $("compose").showModal();
}

document.querySelectorAll("#compose-kind button").forEach((b) => b.addEventListener("click", () => setComposeKind(b.dataset.kind)));

$("compose-form").addEventListener("submit", async (e) => {
  if (e.submitter?.value === "cancel") return;
  e.preventDefault();
  const v = (id) => ($(id)?.value ?? "").trim();
  let data;
  if (composeKind === "duyuru") data = { title: v("f-title"), body: v("f-body"), important: $("f-imp").checked };
  if (composeKind === "toplanti") data = { title: v("f-title"), date: v("f-date"), time: v("f-time"), duration: Number(v("f-dur")), location: v("f-loc"), agenda: v("f-agenda") };
  if (composeKind === "veri") data = { title: v("f-title"), category: v("f-cat") || "Genel", body: v("f-body") };
  const errEl = $("compose-error");
  const fail = (m) => { errEl.innerHTML = icon("alert") + `<div>${esc(m)}</div>`; errEl.hidden = false; };
  if (!data.title) return fail("Lütfen bir başlık girin.");
  if ((composeKind !== "toplanti") && !data.body) return fail("Lütfen içerik girin.");
  if (composeKind === "toplanti" && (!data.date || !data.time)) return fail("Lütfen tarih ve saat seçin.");

  const btn = $("compose-submit");
  setBusy(btn, true, "Şifreleniyor");
  try {
    const payload = await encryptItem(state.dk, composeKind, data);
    await api("/items", { method: "POST", body: payload });
    $("compose").close();
    toast(`${KIND_LABEL[composeKind]} şifrelenerek yayınlandı`);
    await loadItems();
    if (state.view !== "genel") state.view = composeKind;
    render();
  } catch (ex) {
    fail(ex.message);
  } finally {
    setBusy(btn, false);
  }
});

// ---------------------------------------------------------------------------
// Okuma penceresi
// ---------------------------------------------------------------------------

function openItem(id) {
  const it = state.items.find((i) => i.id === id);
  if (!it) return;
  const d = it.data;
  let tag = "", body = "";
  if (it.kind === "duyuru") {
    tag = d.important ? '<span class="tag tag-warn">Önemli duyuru</span>' : '<span class="tag tag-brand">Duyuru</span>';
    body = `<h3>${uc(d.title)}</h3>
      <div class="meta"><span>${icon("users")}${uc(it.author)}</span><span>${icon("clock")}${esc(new Date(it.created_at * 1000).toLocaleString(LOCALE, { dateStyle: "long", timeStyle: "short" }))}</span>${isManager() ? `<span>${icon("eye")}${it.reads} kişi okudu</span>` : ""}</div>
      <div class="text">${uc(d.body)}</div>`;
  } else if (it.kind === "toplanti") {
    const at = meetingTime(it);
    tag = '<span class="tag tag-accent">Toplantı</span>';
    body = `<h3>${uc(d.title)}</h3>
      <div class="facts">
        <div class="fact"><small>Tarih</small><b>${at ? esc(fmtDate(at)) : "—"}</b></div>
        <div class="fact"><small>Saat</small><b>${at ? esc(fmtTime(at)) : "—"} · ${esc(d.duration || 60)} dk</b></div>
        <div class="fact"><small>Yer</small><b>${d.location ? uc(d.location) : "Belirtilmedi"}</b></div>
      </div>
      ${d.agenda ? `<div class="section-title" style="margin-top:22px">Gündem</div><div class="text" style="margin-top:0">${uc(d.agenda)}</div>` : ""}`;
  } else {
    tag = `<span class="tag tag-brand">${d.category ? uc(d.category) : "Genel"}</span>`;
    body = `<h3>${uc(d.title)}</h3>
      <div class="meta"><span>${icon("clock")}${esc(timeAgo(it.created_at))} eklendi</span></div>
      <div class="text">${uc(d.body)}</div>`;
  }
  $("reader-tag").innerHTML = tag;
  $("reader-body").innerHTML = body;
  $("reader-foot").innerHTML = `<span class="e2e-note">${icon("lock")}Bu cihazda çözüldü</span>
    ${it.kind === "veri" ? `<button class="btn btn-sm" data-action="copy-record" data-id="${it.id}">${icon("copy")}Kopyala</button>` : ""}
    ${isManager() ? `<button class="btn btn-sm btn-danger" data-action="delete" data-id="${it.id}">${icon("trash")}Sil</button>` : ""}
    <button class="btn btn-sm btn-primary" data-action="close-reader">Kapat</button>`;
  $("reader").showModal();

  if (!isManager() && !it.read_by_me && it.kind === "duyuru") {
    it.read_by_me = true;
    api(`/items/${it.id}/ack`, { method: "POST" }).catch(() => {});
    render();
  }
}
$("reader-close").addEventListener("click", () => $("reader").close());

/** Engel süresi sorar: saniye (-1 kalıcı) ve şifre de değişsin mi; vazgeçilirse null. */
function banDialog(name) {
  return new Promise((resolve) => {
    const dlg = $("ban");
    $("ban-title").textContent = `${name} engellensin mi?`;
    let dur = 86400;
    const opts = [...dlg.querySelectorAll("[data-dur]")];
    const pick = (v) => { dur = v; opts.forEach((b) => b.setAttribute("aria-checked", String(Number(b.dataset.dur) === v))); opts.forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.dur) === v))); };
    opts.forEach((b) => { b.onclick = () => pick(Number(b.dataset.dur)); });
    pick(86400);
    $("ban-rotate").checked = true;
    const done = (v) => { dlg.close(); resolve(v); };
    $("ban-yes").onclick = () => done({ duration: dur, rotate: $("ban-rotate").checked });
    $("ban-no").onclick = () => done(null);
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
  });
}

function confirmDialog(title, text, yes = "Onayla", danger = true) {
  return new Promise((resolve) => {
    $("confirm-title").textContent = title;
    $("confirm-text").textContent = text;
    $("confirm-yes").textContent = yes;
    $("confirm-yes").className = danger ? "btn btn-danger" : "btn btn-primary";
    const dlg = $("confirm");
    const done = (v) => { dlg.close(); resolve(v); };
    $("confirm-yes").onclick = () => done(true);
    $("confirm-no").onclick = () => done(false);
    dlg.oncancel = () => resolve(false);
    dlg.showModal();
  });
}

// ---------------------------------------------------------------------------
// Etkileşimler
// ---------------------------------------------------------------------------

async function logout() {
  try { await api("/logout", { method: "POST" }); } catch { /* yine de çık */ }
  if (isOwner()) forgetDk(state.me.company); // ana yönetici parolayla yeniden açabilir
  location.href = isOwner() ? "giris.html#yonetici" : "giris.html";
}

document.addEventListener("click", async (e) => {
  const t = e.target.closest("[data-view],[data-go],[data-open],[data-compose],[data-action],[data-cat],[data-period]");
  if (!t) return;
  if (t.dataset.view) return go(t.dataset.view);
  if (t.dataset.go) return go(t.dataset.go);
  if (t.dataset.open) return openItem(Number(t.dataset.open));
  if (t.dataset.compose) return openCompose(t.dataset.compose);
  if (t.dataset.cat) { state.vFilter = t.dataset.cat; return render(); }
  if (t.dataset.period) {
    const p = Number(t.dataset.period);
    if (p === state.me.period) return;
    try {
      await api("/settings", { method: "PUT", body: { period: p } });
      state.me.period = p;
      await refreshCode(true);
      toast(`Şirket şifresi artık ${p / 60} dakikada bir yenilenecek`);
      render();
    } catch (ex) { toast(ex.message, "err"); }
    return;
  }

  switch (t.dataset.action) {
    case "logout": return logout();
    case "msg-reply": { state.replyOpen = Number(t.dataset.mid); render(); document.querySelector(`[data-draft="r${t.dataset.mid}"]`)?.focus(); return; }
    case "msg-send": {
      setBusy(t, true);
      try { await sendMessage(t.dataset.parent); }
      catch (ex) { toast(ex.message, "err"); setBusy(t, false); }
      return;
    }
    case "msg-del": {
      const id = Number(t.dataset.mid);
      const m = state.msgs.find((x) => x.id === id);
      const isRoot = m && !m.parent_id;
      if (!(await confirmDialog("Mesaj silinsin mi?", isRoot ? "Mesaj ve altındaki tüm yanıtlar herkes için silinir." : "Yanıt herkes için silinir.", "Sil"))) return;
      try { await api(`/messages/${id}`, { method: "DELETE" }); await loadMessages(); toast("Mesaj silindi"); render(); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "copy-code": return state.code && copyText(state.code.code, "Şirket şifresi kopyalandı");
    case "toggle-code": state.showCode = !state.showCode; return render();
    case "copy-invite": return state.dk && copyText(inviteLink(state.me.company, state.dk), "Davet bağlantısı kopyalandı");
    case "close-reader": return $("reader").close();
    case "copy-record": {
      const it = state.items.find((i) => i.id === Number(t.dataset.id));
      return it && copyText(`${it.data.title}\n\n${it.data.body}`);
    }
    case "rotate": {
      if (!(await confirmDialog("Şirket şifresi şimdi yenilensin mi?", "Mevcut 6 haneli şifre anında geçersiz olacak. Zaten giriş yapmış personelin oturumu açık kalır.", "Yenile"))) return;
      try { await api("/settings", { method: "PUT", body: { rotate_secret: true } }); await refreshCode(true); toast("Yeni şirket şifresi oluşturuldu"); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "revoke": {
      if (!(await confirmDialog("Tüm personel çıkarılsın mı?", "Personel çıkış yapacak ve yeniden şirket şifresiyle girmesi gerekecek. Yöneticiler kanalda kalır.", "Personeli çıkar"))) return;
      try {
        const r = await api("/sessions/revoke", { method: "POST" });
        await refreshSessions();
        toast(`${r.revoked} personel çıkarıldı`);
        render();
      } catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "promote": {
      const name = t.dataset.name;
      if (!(await confirmDialog(`${name} yönetici yapılsın mı?`, "Duyuru, toplantı ve veri ekleyip silebilecek, şirket şifresini görebilecek. Oturumu kullandıkça açık kalacak; şifre değişince çıkmayacak.", "Yönetici yap", false))) return;
      try { await api(`/sessions/${t.dataset.sid}/promote`, { method: "POST" }); await refreshSessions(); toast(`${name} artık yönetici`); render(); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "demote": {
      const name = t.dataset.name;
      if (!(await confirmDialog(`${name} adlı kişinin yöneticiliği alınsın mı?`, "Kanalda normal personel olarak kalır; içerik ekleyip silemez.", "Yetkiyi al"))) return;
      try { await api(`/sessions/${t.dataset.sid}/demote`, { method: "POST" }); await refreshSessions(); toast(`${name} artık personel`); render(); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "unban": {
      if (!(await confirmDialog(`${t.dataset.who} hesabının engeli kaldırılsın mı?`, "Bu hesapla tekrar giriş denenebilir; ceza seviyesi sıfırlanır.", "Engeli kaldır", false))) return;
      try { await api(`/bans/${t.dataset.bid}`, { method: "DELETE" }); await refreshSessions(); toast("Engel kaldırıldı"); render(); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "lockdown": {
      const who = isOwner() ? "Sizin dışınızdaki herkes (yöneticiler dahil)" : "Tüm personel";
      if (!(await confirmDialog("Şifre değiştirilsin ve herkes çıkarılsın mı?", `Mevcut şifre anında geçersiz olur. ${who} kanaldan çıkarılır ve yeni şifreyle tekrar girmesi gerekir.`, "Değiştir ve çıkar"))) return;
      try {
        const r = await api("/sessions/lockdown", { method: "POST" });
        await Promise.all([refreshSessions(), refreshCode(true)]);
        state.showCode = true;
        toast(`Yeni şifre oluşturuldu · ${r.revoked} kişi çıkarıldı`);
        render();
      } catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "ban": {
      const name = t.dataset.name;
      const choice = await banDialog(name);
      if (!choice) return;
      try {
        await api(`/sessions/${t.dataset.sid}/ban`, { method: "POST", body: { duration: choice.duration } });
        if (choice.rotate) { await api("/settings", { method: "PUT", body: { rotate_secret: true } }); await refreshCode(true); }
        await refreshSessions();
        toast(choice.rotate ? `${name} engellendi · şirket şifresi değişti` : `${name} engellendi`);
        render();
      } catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "kick": {
      const name = t.dataset.name;
      if (!(await confirmDialog(`${name} kanaldan çıkarılsın mı?`, "Bu cihazdaki oturumu hemen kapanır. Tekrar girmek için güncel şirket şifresi gerekir.", "Çıkar"))) return;
      try { await api(`/sessions/${t.dataset.sid}`, { method: "DELETE" }); await refreshSessions(); toast(`${name} çıkarıldı`); render(); }
      catch (ex) { toast(ex.message, "err"); }
      return;
    }
    case "delete": {
      const id = Number(t.dataset.id);
      const it = state.items.find((i) => i.id === id);
      const what = it ? `“${it.data.title.length > 60 ? it.data.title.slice(0, 60) + "…" : it.data.title}”` : "Bu içerik";
      if (!(await confirmDialog(`${what} silinsin mi?`, "Herkes için kalıcı olarak kaldırılır, geri alınamaz.", "Sil"))) return;
      try {
        await api(`/items/${id}`, { method: "DELETE" });
        if ($("reader").open) $("reader").close();
        state.items = state.items.filter((i) => i.id !== id); toast("İçerik silindi"); render();
      }
      catch (ex) { toast(ex.message, "err"); }
    }
  }
});

// Yazılan mesaj, ekran yenilense de kaybolmasın; Ctrl/Cmd + Enter gönderir
document.addEventListener("input", (e) => { if (e.target.dataset?.draft) state.drafts[e.target.dataset.draft] = e.target.value; });
document.addEventListener("keydown", (e) => {
  const key = e.target.dataset?.draft;
  if (key && e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    e.target.closest(".composer")?.querySelector('[data-action="msg-send"]')?.click();
  }
});

document.addEventListener("input", (e) => {
  if (e.target.id === "v-search") {
    state.vSearch = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const el = $("v-search");
    el.focus();
    el.setSelectionRange(pos, pos);
  }
});

document.addEventListener("submit", async (e) => {
  if (e.target.id !== "key-form") return;
  e.preventDefault();
  const inv = parseInvite($("key-input").value);
  if (!inv) return toast("Geçerli bir davet bağlantısı değil.", "err");
  if (nameKey(inv.company) !== nameKey(state.me.company)) {
    return toast("Bu bağlantı başka bir şirkete ait.", "err");
  }
  // Kaydetmeden önce anahtarın içerikleri gerçekten çözdüğünü doğrula (yanlış anahtar saklanmasın)
  const { items } = await api("/items");
  if (items.length) {
    try { await decryptItem(inv.dk, items[0]); }
    catch { return toast("Bu bağlantıdaki anahtar şirketin içeriklerini açmıyor. Yöneticinizden güncel davet bağlantısını isteyin.", "err"); }
  }
  saveDk(state.me.company, inv.dk);
  state.dk = inv.dk;
  state.fp = await fingerprint(inv.dk);
  await loadItems();
  toast("Anahtar eklendi, içerikler çözüldü");
  render();
});

$("logout").addEventListener("click", logout);
$("new-btn").addEventListener("click", () => openCompose());
$("menu-btn").addEventListener("click", () => $("app").classList.add("menu-open"));
$("tab-more").addEventListener("click", () => $("app").classList.add("menu-open"));
$("scrim").addEventListener("click", () => $("app").classList.remove("menu-open"));

// ---------------------------------------------------------------------------
// Başlangıç
// ---------------------------------------------------------------------------

async function refreshSessions() {
  const [ses, bans] = await Promise.all([api("/sessions"), api("/bans").catch(() => ({ bans: [] }))]);
  state.sessions = ses.sessions;
  state.bans = bans.bans;
}

const BAN_STEPS = ["30 dakika", "1 saat", "3 saat", "1 gün", "1 hafta", "kalıcı"];
function bansSection() {
  if (!state.bans.length) return "";
  const rows = state.bans.map((b) => {
    const until = b.permanent ? '<span class="tag tag-danger">Kalıcı</span>'
      : `<span class="muted">${esc(new Date(b.banned_until * 1000).toLocaleString(LOCALE, { dateStyle: "short", timeStyle: "short" }))}'e kadar</span>`;
    return `<tr>
      <td><span class="who"><span class="av ban">${icon("lock")}</span>${uc(b.who)}</span></td>
      <td>${b.kind === "manual" ? '<span class="tag tag-danger">Yönetici engelledi</span>' : b.kind === "owner" ? '<span class="tag tag-warn">Yönetici girişi</span>' : '<span class="tag">Personel girişi</span>'}</td>
      <td>${b.kind === "manual" ? "Elle konan engel" : `${b.level}. engel · ${esc(BAN_STEPS[Math.min(b.level, 6) - 1] || "")}`}<br>${until}</td>
      <td><div class="row-actions"><button class="btn btn-sm" data-action="unban" data-bid="${b.id}" data-who="${esc(b.who)}">${icon("refresh")}Engeli kaldır</button></div></td>
    </tr>`;
  }).join("");
  return `<div class="section-title" style="margin-top:28px">Engellenen hesaplar (${state.bans.length})</div>
  <div class="alert alert-warn" style="margin-bottom:14px">${icon("alert")}<div>Engelleri yöneticiler koyabilir; ayrıca bir hesaba 4 kez yanlış şifre girilince hesap kendiliğinden engellenir ve her tekrarda süre uzar: 30 dk, 1 saat, 3 saat, 1 gün, 1 hafta, sonra kalıcı. Başkası adınızı yazarak sizi kilitlemiş olabilir: kişiyi tanıyorsanız engeli kaldırın, ceza sıfırlanır.</div></div>
  <div class="card table-card"><table class="people"><thead><tr><th>Hesap</th><th>Giriş türü</th><th>Engel</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function refreshAll() {
  const jobs = [loadItems(), loadMessages()];
  if (isManager()) jobs.push(refreshSessions());
  await Promise.all(jobs);
}

async function init() {
  if (!cryptoAvailable()) {
    content.innerHTML = `<div class="alert alert-warn">${icon("alert")}<div>Bu tarayıcı güvenli şifrelemeyi desteklemiyor ya da sayfa HTTPS üzerinden açılmamış.</div></div>`;
    return;
  }
  try {
    state.me = await api("/me");
  } catch {
    location.href = "giris.html";
    return;
  }
  const m = state.me;
  $("company-name").textContent = m.company;
  $("crumb-company").textContent = m.company;
  $("company-av").textContent = initials(m.company);
  $("me-name").textContent = m.display_name;
  $("me-av").textContent = initials(m.display_name);
  $("me-role").textContent = ROLE_LABEL[m.role] || "Personel";
  document.querySelectorAll(".manager-only").forEach((el) => (el.hidden = !isManager()));
  document.querySelectorAll(".owner-only").forEach((el) => (el.hidden = !isOwner()));

  state.dk = loadDk(m.company);
  if (state.dk) state.fp = await fingerprint(state.dk);

  try {
    const changed = sessionStorage.getItem("kale.roleChanged");
    if (changed) {
      sessionStorage.removeItem("kale.roleChanged");
      setTimeout(() => toast(changed === "admin" ? "Yönetici yapıldınız. Artık içerik ekleyip silebilirsiniz." : "Yöneticilik yetkiniz kaldırıldı."), 300);
    }
  } catch { /* yok */ }

  const hash = location.hash.slice(1);
  if (hash === "hosgeldin") {
    toast("Şirket hesabınız hazır! Şimdi personelinizi davet edin.");
    history.replaceState(null, "", "#genel");
  } else if (VIEWS[hash]) {
    state.view = hash;
  }

  try {
    await Promise.all([refreshAll(), isManager() ? refreshCode(false) : null]);
  } catch (ex) {
    if (ex.status === 401) { location.href = "giris.html"; return; }
    toast(ex.message, "err");
  }
  render();

  // Arka planda yeni içerikleri kontrol et
  setInterval(async () => {
    if (document.hidden || document.querySelector("dialog[open]")) return;
    try {
      const before = state.items.length;
      // Rol değiştiyse (yönetici yapıldı ya da yetki alındı) paneli yeni yetkilerle aç
      const me = await api("/me");
      if (me.role !== state.me.role) {
        try { sessionStorage.setItem("kale.roleChanged", me.role); } catch { /* yok */ }
        location.reload();
        return;
      }
      const msgBefore = unreadMsgs();
      await refreshAll();
      if (state.items.length > before && !isManager()) toast("Yeni içerik var");
      if (state.view !== "mesaj" && unreadMsgs() > msgBefore) toast("Yeni mesaj var");
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA" || ae.isContentEditable);
      if (!typing) render();
    } catch (ex) {
      if (ex.status === 401) location.href = "giris.html";
    }
  }, 30000);

  // Mesajlar ekranı açıkken konuşma daha sık yenilenir
  setInterval(async () => {
    if (state.view !== "mesaj" || document.hidden || document.querySelector("dialog[open]")) return;
    try {
      const n = state.msgs.length;
      await loadMessages();
      const ae = document.activeElement;
      const typing = ae && (ae.tagName === "INPUT" || ae.tagName === "TEXTAREA");
      if (state.msgs.length !== n && !typing) render();
    } catch { /* bir sonraki turda */ }
  }, 6000);
}

init();
