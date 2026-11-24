// Kale — DEMO modu.
// Rust sunucusunun API'sini tarayıcı içinde taklit eder; böylece site sunucusuz
// test edilebilir. Veriler yalnızca bu tarayıcının localStorage'ında tutulur.
// Sadece demo derlemesine eklenir, gerçek sürümde yoktur.
(function () {
  "use strict";
  const DB_KEY = "kale.demo.db";
  const SID_KEY = "kale.demo.sid";
  const STAFF_TTL = 12 * 3600, OWNER_TTL = 7 * 24 * 3600, ADMIN_TTL = 90 * 86400, TRIAL = 14 * 86400, GRACE = 90;
  const now = () => Math.floor(Date.now() / 1000);
  const nameKey = (s) => String(s || "").trim().split(/\s+/).join(" ").replace(/[İIı]/g, "i").toLowerCase();
  const b64 = (u8) => btoa(String.fromCharCode(...u8));
  const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  function load() {
    try { return JSON.parse(localStorage.getItem(DB_KEY)) || null; } catch { return null; }
  }
  let mem = load() || { seq: 1, companies: [], sessions: [], items: [], acks: [] };
  const save = () => { try { localStorage.setItem(DB_KEY, JSON.stringify(mem)); } catch { /* yok */ } };
  const sid = { get() { try { return localStorage.getItem(SID_KEY); } catch { return null; } },
    set(v) { try { v ? localStorage.setItem(SID_KEY, v) : localStorage.removeItem(SID_KEY); } catch { /* yok */ } } };

  // ---- C++ motorunun JS karşılığı (HMAC-SHA256 TOTP) ----
  async function hotp(secretB64, counter) {
    const key = await crypto.subtle.importKey("raw", unb64(secretB64), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const msg = new Uint8Array(8);
    let c = counter;
    for (let i = 7; i >= 0; i--) { msg[i] = c % 256; c = Math.floor(c / 256); }
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
    const o = mac[31] & 0x0f;
    const bin = ((mac[o] & 0x7f) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3];
    return bin % 1000000;
  }
  const codeFor = (co) => hotp(co.otp_secret, Math.floor(now() / co.period));
  async function verify(co, code) {
    const t = now(), step = Math.floor(t / co.period);
    if ((await hotp(co.otp_secret, step)) === code) return true;
    return t % co.period < GRACE && (await hotp(co.otp_secret, step - 1)) === code;
  }
  const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(32)));

  const err = (status, error) => ({ status, body: { error } });
  const ok = (body) => ({ status: 200, body });

  function session() {
    const t = sid.get();
    const s = t && mem.sessions.find((x) => x.token === t && x.expires_at > now());
    if (s) { s.last_seen = now(); if (s.role === "admin") s.expires_at = now() + ADMIN_TTL; }
    return s || null;
  }
  function newSession(co, role, display) {
    const token = b64(crypto.getRandomValues(new Uint8Array(24)));
    mem.sessions = mem.sessions.filter((x) => x.expires_at > now());
    mem.sessions.push({ token, company_id: co.id, role, display_name: display, created_at: now(), last_seen: now(),
      expires_at: now() + (role === "owner" ? OWNER_TTL : STAFF_TTL) });
    sid.set(token);
  }
  const company = (id) => mem.companies.find((c) => c.id === id);
  const byName = (n) => mem.companies.find((c) => c.name_key === nameKey(n));

  // Kaba kuvvet sınırı (sunucudakiyle aynı mantık)
  // Kademeli engel (sunucudaki bans.rs ile aynı kurallar): 4 hatalı deneme → 30 dk, 1 sa, 3 sa, 1 gün, 1 hafta, kalıcı
  const STEPS = [1800, 3600, 3 * 3600, 86400, 7 * 86400], PER_STEP = 4;
  const durTr = (x) => x >= 86400 ? `${Math.ceil(x / 86400)} gün` : x >= 3600 ? `${Math.ceil(x / 3600)} saat` : `${Math.max(1, Math.ceil(x / 60))} dakika`;
  const banOf = (k) => (mem.bans = mem.bans || []).find((b) => b.key === k);
  function banResp(b) {
    if (!b) return null;
    if (b.banned_until === -1) return err(429, "Bu hesap kalıcı olarak engellendi. Şirket yöneticinizden engeli kaldırmasını isteyin.");
    if (b.banned_until > now()) return err(429, `Bu hesap ${durTr(b.banned_until - now())} süreyle engellendi.`);
    return null;
  }
  function badAttempt(k, kind, co, who, msg) {
    let b = banOf(k);
    if (!b) { b = { id: mem.seq++, key: k, kind, company_id: co ? co.id : null, who, fails: 0, level: 0, banned_until: 0, last_fail: 0 }; mem.bans.push(b); }
    if (now() - b.last_fail > 86400) b.fails = 0;
    b.fails++; b.last_fail = now(); if (co) b.company_id = co.id;
    if (b.fails >= PER_STEP) { b.level++; b.banned_until = b.level > STEPS.length ? -1 : now() + STEPS[b.level - 1]; b.fails = 0; return banResp(b); }
    const left = PER_STEP - b.fails;
    return err(401, msg + (left <= 2 ? ` ${left} deneme hakkınız kaldı; sonra hesabınız geçici olarak engellenir.` : ""));
  }
  const goodAttempt = (k) => { const b = banOf(k); if (b) b.fails = 0; };

  async function route(method, path, q, body) {
    if (method === "POST" && path === "/companies") {
      const name = String(body.name || "").trim();
      if (nameKey(name).length < 2 || nameKey(name).length > 64) return err(400, "Şirket adı 2–64 karakter olmalıdır.");
      if (byName(name)) return err(409, "Bu isimde bir şirket zaten kayıtlı.");
      const co = { id: mem.seq++, name, name_key: nameKey(name), auth_key: body.auth_key, kdf_salt: body.kdf_salt,
        wrapped_dk: body.wrapped_dk, wrap_iv: body.wrap_iv, otp_secret: newSecret(), period: body.period,
        plan: body.plan, created_at: now(), trial_until: now() + TRIAL };
      mem.companies.push(co);
      newSession(co, "owner", "Yönetim");
      return ok({ ok: true, company: name });
    }
    if (method === "GET" && path === "/companies/salt") {
      const co = byName(q.get("name"));
      return ok({ kdf_salt: co ? co.kdf_salt : b64(new Uint8Array(16).fill(7)) });
    }
    if (method === "POST" && path === "/login/owner") {
      const k = "owner:" + nameKey(body.name) + ":-";
      const blocked = banResp(banOf(k)); if (blocked) return blocked;
      const co = byName(body.name);
      if (!co || co.auth_key !== body.auth_key) return badAttempt(k, "owner", co, "Ana yönetici", "Şirket adı veya yönetici parolası hatalı.");
      goodAttempt(k);
      newSession(co, "owner", "Yönetim");
      return ok({ ok: true, company: co.name, wrapped_dk: co.wrapped_dk, wrap_iv: co.wrap_iv });
    }
    if (method === "POST" && path === "/login/staff") {
      const display = String(body.display_name || "").trim().slice(0, 48);
      if (display.length < 2) return err(400, "Lütfen adınızı ve soyadınızı girin.");
      const code = String(body.code || "").replace(/\s/g, "");
      if (!/^\d{6}$/.test(code)) return err(400, "Şirket şifresi 6 haneli olmalıdır.");
      const k = "staff:" + nameKey(body.name) + ":" + nameKey(display);
      const blocked = banResp(banOf(k)); if (blocked) return blocked;
      const co = byName(body.name);
      if (!co || !(await verify(co, Number(code)))) return badAttempt(k, "staff", co, display, "Şirket adı veya şirket şifresi hatalı.");
      goodAttempt(k);
      newSession(co, "staff", display);
      return ok({ ok: true, company: co.name });
    }
    if (method === "POST" && path === "/logout") {
      const t = sid.get();
      mem.sessions = mem.sessions.filter((x) => x.token !== t);
      sid.set(null);
      return ok({ ok: true });
    }

    const s = session();
    if (!s) return err(401, "Oturum bulunamadı veya süresi doldu.");
    const co = company(s.company_id);
    const owner = s.role === "owner";
    const manager = owner || s.role === "admin";
    const needOwner = () => err(403, "Bu işlem yalnızca ana yöneticiye açıktır.");
    const needManager = () => err(403, "Bu işlem yalnızca yöneticilere açıktır.");
    const pid = (x) => x.token.replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
    const findSess = (id) => mem.sessions.find((x) => x.company_id === co.id && x.expires_at > now() && pid(x) === id);

    if (method === "GET" && path === "/me") {
      const r = { role: s.role, display_name: s.display_name, company: co.name, period: co.period };
      if (owner) Object.assign(r, { plan: co.plan, trial_until: co.trial_until });
      return ok(r);
    }
    if (method === "GET" && path === "/code") {
      if (!manager) return needManager();
      return ok({ code: String(await codeFor(co)).padStart(6, "0"), period: co.period, remaining: co.period - (now() % co.period) });
    }
    if (method === "PUT" && path === "/settings") {
      if (!manager) return needManager();
      if (body.period && !owner) return err(403, "Yenilenme sıklığını yalnızca ana yönetici değiştirebilir.");
      if (body.period) co.period = body.period;
      if (body.rotate_secret) co.otp_secret = newSecret();
      return ok({ ok: true });
    }
    if (method === "GET" && path === "/sessions") {
      if (!manager) return needManager();
      return ok({ sessions: mem.sessions.filter((x) => x.company_id === co.id && x.role !== "owner" && x.expires_at > now())
        .sort((a, b) => (b.role === "admin") - (a.role === "admin") || b.last_seen - a.last_seen)
        .map((x) => ({ id: pid(x), display_name: x.display_name, role: x.role, created_at: x.created_at, last_seen: x.last_seen, me: x === s })) });
    }
    if (method === "GET" && path === "/bans") {
      if (!manager) return needManager();
      return ok({ bans: (mem.bans || []).filter((b) => b.company_id === co.id && (b.banned_until === -1 || b.banned_until > now()))
        .map((b) => ({ id: b.id, kind: b.kind, who: b.who, level: b.level, permanent: b.banned_until === -1, banned_until: b.banned_until, last_fail: b.last_fail })) });
    }
    const bm = path.match(/^\/bans\/(\d+)$/);
    if (method === "DELETE" && bm) {
      if (!manager) return needManager();
      const b = (mem.bans || []).find((x) => x.id === Number(bm[1]) && x.company_id === co.id);
      if (!b) return err(404, "Engel bulunamadı.");
      mem.bans = mem.bans.filter((x) => x !== b); return ok({ ok: true });
    }
    if (method === "POST" && path === "/sessions/lockdown") {
      if (!manager) return needManager();
      co.otp_secret = newSecret();
      const roles = owner ? ["staff", "admin"] : ["staff"];
      const before = mem.sessions.length;
      mem.sessions = mem.sessions.filter((x) => !(x.company_id === co.id && roles.includes(x.role) && x !== s));
      return ok({ ok: true, revoked: before - mem.sessions.length });
    }
    let sm = path.match(/^\/sessions\/([A-Za-z0-9]{16})(\/promote|\/demote|\/ban)?$/);
    if (sm) {
      const target = findSess(sm[1]);
      if (!target) return err(404, "Oturum bulunamadı.");
      if (method === "POST" && sm[2] === "/promote") {
        if (!owner) return needOwner();
        if (target.role === "owner") return err(400, "Bu oturumun yetkisi değiştirilemez.");
        target.role = "admin"; target.expires_at = now() + ADMIN_TTL; return ok({ ok: true });
      }
      if (method === "POST" && sm[2] === "/demote") {
        if (!owner) return needOwner();
        if (target.role !== "admin") return err(400, "Bu kişi zaten yönetici değil.");
        target.role = "staff"; target.expires_at = Math.min(target.expires_at, now() + STAFF_TTL); return ok({ ok: true });
      }
      if (method === "POST" && sm[2] === "/ban") {
        if (!manager) return needManager();
        if (![3600, 86400, 604800, -1].includes(body.duration)) return err(400, "Geçersiz engel süresi.");
        if (target.role === "owner" || (target.role === "admin" && !owner)) return err(403, "Yöneticileri yalnızca ana yönetici engelleyebilir.");
        const who = nameKey(target.display_name), k = "staff:" + co.name_key + ":" + who;
        let b = banOf(k);
        if (!b) { b = { id: mem.seq++, key: k, fails: 0, level: 0 }; mem.bans.push(b); }
        Object.assign(b, { kind: "manual", company_id: co.id, who: target.display_name, fails: 0, banned_until: body.duration === -1 ? -1 : now() + body.duration, last_fail: now() });
        const before = mem.sessions.length;
        mem.sessions = mem.sessions.filter((x) => !(x === target || (x.company_id === co.id && x.role === "staff" && nameKey(x.display_name) === who)));
        return ok({ ok: true, closed: before - mem.sessions.length });
      }
      if (method === "DELETE" && !sm[2]) {
        if (!manager) return needManager();
        if (target.role === "owner" || (target.role === "admin" && !owner)) return err(403, "Yöneticileri yalnızca ana yönetici çıkarabilir.");
        mem.sessions = mem.sessions.filter((x) => x !== target); return ok({ ok: true });
      }
    }
    if (method === "POST" && path === "/sessions/revoke") {
      if (!manager) return needManager();
      const before = mem.sessions.length;
      mem.sessions = mem.sessions.filter((x) => !(x.company_id === co.id && x.role === "staff"));
      return ok({ ok: true, revoked: before - mem.sessions.length });
    }
    if (method === "GET" && path === "/items") {
      const me = nameKey(s.display_name);
      return ok({ items: mem.items.filter((i) => i.company_id === co.id).sort((a, b) => b.created_at - a.created_at).map((i) => ({
        id: i.id, kind: i.kind, iv: i.iv, ct: i.ct, author: i.author, created_at: i.created_at,
        reads: mem.acks.filter((a) => a.item_id === i.id).length,
        read_by_me: mem.acks.some((a) => a.item_id === i.id && a.reader === me),
      })) });
    }
    if (method === "POST" && path === "/items") {
      if (!manager) return needManager();
      const id = mem.seq++;
      mem.items.push({ id, company_id: co.id, kind: body.kind, iv: body.iv, ct: body.ct, author: s.display_name, created_at: now() });
      return ok({ ok: true, id });
    }
    let m = path.match(/^\/items\/(\d+)$/);
    if (method === "DELETE" && m) {
      if (!manager) return needManager();
      const id = Number(m[1]);
      mem.items = mem.items.filter((i) => !(i.id === id && i.company_id === co.id));
      mem.acks = mem.acks.filter((a) => a.item_id !== id);
      return ok({ ok: true });
    }
    m = path.match(/^\/items\/(\d+)\/ack$/);
    if (method === "POST" && m) {
      const id = Number(m[1]), reader = nameKey(s.display_name);
      if (!manager && !mem.acks.some((a) => a.item_id === id && a.reader === reader)) mem.acks.push({ item_id: id, reader });
      return ok({ ok: true });
    }
    // Mesajlar
    if (method === "GET" && path === "/messages") {
      return ok({ messages: (mem.messages || []).filter((x) => x.company_id === co.id).map((x) => ({
        id: x.id, parent_id: x.parent_id, iv: x.iv, ct: x.ct, author: x.author, author_role: x.author_role, mine: x.author_sess === s.token, created_at: x.created_at })) });
    }
    if (method === "POST" && path === "/messages") {
      mem.messages = mem.messages || [];
      if (body.parent_id) {
        const root = mem.messages.find((x) => x.id === body.parent_id && x.company_id === co.id);
        if (!root) return err(404, "Yanıtlanan mesaj bulunamadı.");
        if (root.parent_id) return err(400, "Yanıtlar konuşmanın ilk mesajına verilir.");
      }
      const id = mem.seq++;
      mem.messages.push({ id, company_id: co.id, parent_id: body.parent_id || null, iv: body.iv, ct: body.ct, author: s.display_name, author_role: s.role, author_sess: s.token, created_at: now() });
      return ok({ ok: true, id });
    }
    const mm = path.match(/^\/messages\/(\d+)$/);
    if (method === "DELETE" && mm) {
      const id = Number(mm[1]); const x = (mem.messages || []).find((y) => y.id === id && y.company_id === co.id);
      if (!x) return err(404, "Mesaj bulunamadı.");
      if (x.author_sess !== s.token && !manager) return err(403, "Yalnızca kendi mesajınızı silebilirsiniz.");
      mem.messages = mem.messages.filter((y) => y.id !== id && y.parent_id !== id); return ok({ ok: true });
    }
    return err(404, "Bulunamadı.");
  }

  const realFetch = window.fetch.bind(window);
  window.fetch = async function (input, init = {}) {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const i = url.pathname.indexOf("/api/");
    if (i === -1) return realFetch(input, init);
    mem = load() || mem; // diğer sekmelerdeki değişiklikleri al
    const path = url.pathname.slice(i + 4);
    let body = {};
    try { body = init.body ? JSON.parse(init.body) : {}; } catch { /* boş */ }
    await new Promise((r) => setTimeout(r, 120)); // ağ gecikmesi hissi
    const res = await route((init.method || "GET").toUpperCase(), path, url.searchParams, body);
    save();
    return new Response(JSON.stringify(res.body), { status: res.status, headers: { "Content-Type": "application/json" } });
  };

  // ---- Örnek şirket ----
  const SAMPLE = { name: "Claude", password: "Kale-Demo-2026" };
  async function seed() {
    if (byName(SAMPLE.name)) return;
    const c = await import(new URL("assets/crypto.js", document.baseURI).href);
    const { dk, payload } = await c.setupCompanyKeys(SAMPLE.password);
    const co = { id: mem.seq++, name: SAMPLE.name, name_key: nameKey(SAMPLE.name), ...payload, otp_secret: newSecret(),
      period: 1800, plan: "yillik", created_at: now(), trial_until: now() + TRIAL };
    mem.companies.push(co);
    const day = (n, hhmm) => { const d = new Date(Date.now() + n * 86400000); return [`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, hhmm]; };
    const [d1, t1] = day(1, "14:00"), [d2, t2] = day(4, "10:00");
    const rows = [
      ["veri", { title: "Acil durum telefonları", category: "İletişim", body: "Güvenlik: 0212 000 00 00\nBilgi işlem: dahili 404\nİK: dahili 210" }, 5],
      ["veri", { title: "Masraf beyanı nasıl yapılır?", category: "Prosedürler", body: "1. Fişin fotoğrafını çekin.\n2. Ay sonuna kadar muhasebeye iletin.\n3. Onaylanan masraflar bir sonraki maaşla ödenir." }, 4],
      ["toplanti", { title: "Çeyrek değerlendirme", date: d1, time: t1, duration: 60, location: "Büyük salon", agenda: "1. Satış rakamları\n2. Yeni dönem bütçesi\n3. Soru-cevap" }, 3],
      ["toplanti", { title: "Satış ekibi haftalık", date: d2, time: t2, duration: 45, location: "Online", agenda: "" }, 2],
      ["duyuru", { title: "Ofis Cuma 13:00'te kapanıyor", body: "Bayram öncesi ofisimiz Cuma günü 13:00'te kapanacaktır. Herkese iyi bayramlar!", important: false }, 1],
      ["duyuru", { title: "Yeni izin politikası yürürlükte", body: "Yıllık izin talepleri artık en az 7 gün önceden yöneticinize iletilmelidir. Ayrıntılar Şirket verileri > Prosedürler bölümünde.", important: true }, 0],
    ];
    for (const [kind, data, hoursAgo] of rows) {
      const enc = await c.encryptItem(dk, kind, data);
      mem.items.push({ id: mem.seq++, company_id: co.id, kind, iv: enc.iv, ct: enc.ct, author: "Yönetim", created_at: now() - hoursAgo * 3600 - 60 });
    }
    save();
    return { dk, link: c.inviteLink(SAMPLE.name, dk) };
  }

  // ---- Test yardımcısı (sağ alttaki kutu) ----
  const css = `
  .demo-dock{position:fixed;z-index:90;right:max(16px,env(safe-area-inset-right,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));width:min(320px,calc(100vw - 32px));
    background:var(--surface);color:var(--text);border:1px solid var(--border-strong);border-radius:16px;box-shadow:var(--shadow-lg);font-size:13.5px;overflow:hidden}
  .demo-dock header{display:flex;align-items:center;gap:8px;padding:10px 12px;background:var(--warn-soft);color:var(--warn);font-weight:700;cursor:pointer}
  .demo-dock header span{margin-left:auto;font-weight:500;color:var(--text-3)}
  .demo-dock .bd{padding:12px;display:grid;gap:10px;max-height:min(60vh,520px);overflow:auto}
  .demo-dock .co{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:8px 10px;border-radius:10px;background:var(--bg-2)}
  .demo-dock .co b{font-family:var(--mono);font-size:16px;letter-spacing:.08em}
  .demo-dock button{height:32px;border-radius:9px;border:1px solid var(--border-strong);background:var(--surface-2);color:var(--text);font-weight:600;cursor:pointer;padding:0 10px}
  .demo-dock button:hover{background:var(--surface-3)}
  .demo-dock .muted{color:var(--text-2);line-height:1.45}
  .demo-dock .row{display:flex;gap:6px;flex-wrap:wrap}
  .demo-dock.min .bd{display:none}
  @media (max-width:900px){.demo-dock{width:auto;left:auto;font-size:13px}.demo-dock:not(.min){width:min(320px,calc(100vw - 32px))}.demo-dock header span{display:none}}
  @media (max-width:900px){body:has(.tabbar) .demo-dock{bottom:calc(84px + env(safe-area-inset-bottom,0px))}}`;

  async function renderDock(dock) {
    mem = load() || mem;
    const bd = dock.querySelector(".bd");
    const cos = await Promise.all(mem.companies.map(async (co) => [co, String(await codeFor(co)).padStart(6, "0")]));
    const sample = byName(SAMPLE.name);
    const curSid = sid.get();
    const sessRows = mem.sessions.filter((x) => x.expires_at > now());
    const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    bd.innerHTML = `
      <div class="muted">Sunucu yok; her şey bu tarayıcıda çalışır. Personel girişini denemek için şirketin güncel şifresi:</div>
      ${cos.length ? cos.map(([co, code]) => `<div class="co"><span>${esc(co.name)}</span><b>${code}</b><button data-fill="${esc(co.name)}" data-code="${code}">Doldur</button></div>`).join("")
        : `<div class="muted">Henüz şirket yok.</div>`}
      ${sample ? `<div class="muted">Örnek ana yönetici: <b>${SAMPLE.name}</b> / <b>${SAMPLE.password}</b></div>` : ""}
      ${sessRows.length > 1 ? `<div class="muted">Bu tarayıcıdaki oturumlar (yönetici yapmayı denemek için aralarında geçin):</div>
        ${sessRows.map((x) => `<div class="co"><span>${esc(x.display_name)} · <small>${({ owner: "Ana yönetici", admin: "Yönetici", staff: "Personel" })[x.role]}</small></span>${x.token === curSid ? "<b>şu an</b>" : `<button data-switch="${esc(x.token)}">Geç</button>`}</div>`).join("")}` : ""}
      <div class="row">
        ${sample ? "" : `<button data-act="seed">Örnek şirketi kur</button>`}
        <button data-act="reset">Demoyu sıfırla</button>
      </div>`;
  }

  function mountDock() {
    if (!document.body || document.querySelector(".demo-dock")) return;
    const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
    const dock = document.createElement("aside");
    dock.className = "demo-dock";
    // Giriş ekranında açık başlar; diğer sayfalarda içeriğin üstünü kapatmasın diye küçük başlar
    let min = innerWidth < 900 || !/giris\.html$/.test(location.pathname);
    if (/giris\.html$/.test(location.pathname)) { try { const v = localStorage.getItem("kale.demo.min"); if (v !== null) min = v === "1"; } catch { /* yok */ } }
    if (min) dock.classList.add("min");
    dock.innerHTML = `<header>DEMO · Test yardımcısı<span>gizle / göster</span></header><div class="bd"></div>`;
    document.body.appendChild(dock);
    dock.querySelector("header").addEventListener("click", () => {
      dock.classList.toggle("min");
      try { localStorage.setItem("kale.demo.min", dock.classList.contains("min") ? "1" : "0"); } catch { /* yok */ }
    });
    dock.addEventListener("click", async (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (b.dataset.switch) {
        sid.set(b.dataset.switch);
        location.href = "panel.html";
        return;
      }
      if (b.dataset.fill) {
        const company = document.getElementById("s-company");
        if (!company) { location.href = "giris.html"; return; }
        document.querySelector('[data-tab="staff"]')?.click();
        company.value = b.dataset.fill;
        const name = document.getElementById("s-name");
        if (!name.value) name.value = "Ayşe Yılmaz";
        const cells = document.querySelectorAll("#otp input");
        b.dataset.code.split("").forEach((d, i) => { cells[i].value = d; cells[i].classList.add("filled"); });
        cells[5].focus();
      }
      if (b.dataset.act === "seed") {
        b.disabled = true; b.textContent = "Kuruluyor…";
        const r = await seed();
        if (r) { location.href = r.link; setTimeout(() => location.reload(), 50); }
        else renderDock(dock);
      }
      if (b.dataset.act === "reset") {
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Emin misiniz? Tekrar tıklayın"; return; }
        try { Object.keys(localStorage).filter((k) => k.startsWith("kale.")).forEach((k) => localStorage.removeItem(k)); } catch { /* yok */ }
        mem = { seq: 1, companies: [], sessions: [], items: [], acks: [] };
        location.href = "site.html";
      }
    });
    renderDock(dock);
    setInterval(() => renderDock(dock), 15000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mountDock);
  else mountDock();
})();
