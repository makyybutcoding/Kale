const { chromium } = require('playwright'); const { execSync } = require('child_process');
const S = process.argv[2], B = 'http://localhost:8093/';
const ok = (c, m) => console.log((c ? 'GEÇTİ ' : 'KALDI ') + m);
const sql = (q) => execSync(`python3 -c "import sqlite3;c=sqlite3.connect('${S}/kb/kale.db');r=c.execute(\\"${q}\\").fetchall();c.commit();print(r)"`).toString().trim();
(async () => {
  const b = await chromium.launch();
  // Testler Türkçe metinlerle yazıldı: tarayıcı dili Türkçe olsun (site dili tarayıcıdan seçiliyor)
  { const nc = b.newContext.bind(b); b.newContext = (o = {}) => nc({ locale: 'tr-TR', ...o }); }
  const o = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
  await o.goto(B + 'kayit.html'); await o.fill('#company', 'Engel A.Ş.'); await o.fill('#pass', 'Engel-Parola-2026'); await o.fill('#pass2', 'Engel-Parola-2026');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 30000 }); await o.waitForTimeout(800);
  const code = async () => (await (await o.request.get(B + 'api/code')).json()).code;
  const bad = async () => { const c = await code(); return String((Number(c) + 1) % 1e6).padStart(6, '0'); };
  const api = await b.newContext(); // personelin cihazı
  const login = async (c) => { const r = await api.request.post(B + 'api/login/staff', { data: { name: 'Engel A.Ş.', code: c, display_name: 'Deneme Kişi' } }); return [r.status(), (await r.json()).error || 'ok']; };

  // 1. basamak: 3 yanlışta uyarı, 4.'de 30 dakika
  let r;
  r = await login(await bad()); ok(r[0] === 401 && !/hakkınız/.test(r[1]), `1. yanlış: 401, uyarısız → "${r[1]}"`);
  r = await login(await bad()); ok(r[0] === 401 && /2 deneme hakkınız/.test(r[1]), `2. yanlış: "${r[1]}"`);
  r = await login(await bad()); ok(r[0] === 401 && /1 deneme hakkınız/.test(r[1]), `3. yanlış: "${r[1]}"`);
  r = await login(await bad()); ok(r[0] === 429 && /Bu hesap 30 dakika/.test(r[1]), `4. yanlış → engel: "${r[1]}"`);
  r = await login(await code()); ok(r[0] === 429, 'engelliyken DOĞRU şifre de reddediliyor');

  // Basamaklar: süreyi doldur, 4 yanlış daha
  for (const [lvl, beklenen] of [[2, '1 saat'], [3, '3 saat'], [4, '1 gün'], [5, '7 gün'], [6, 'kalıcı']]) {
    sql(`UPDATE bans SET banned_until = strftime('%s','now') - 1 WHERE kind='staff'`);
    for (let i = 0; i < 3; i++) await login(await bad());
    r = await login(await bad());
    const rx = beklenen === 'kalıcı' ? /hesap kalıcı olarak engellendi/ : new RegExp(beklenen);
    ok(r[0] === 429 && rx.test(r[1]), `${lvl}. engel (${beklenen}): "${r[1]}"`);
  }
  ok(sql(`SELECT level, banned_until FROM bans WHERE kind='staff'`).includes('6, -1'), 'veritabanında seviye 6, kalıcı (-1)');
  sql(`UPDATE bans SET banned_until = 0 WHERE 0`); // değişiklik yok
  r = await login(await code()); ok(r[0] === 429, 'kalıcı engel: doğru şifre yine reddediliyor');

  // Başka şirket / başka giriş türü etkilenmiyor
  const r2 = await api.request.post(B + 'api/login/staff', { data: { name: 'Engel A.Ş.', code: await code(), display_name: 'Başka Kişi' } });
  ok(r2.status() === 200, 'aynı şirkette, aynı cihazdan BAŞKA kişi giriş yapabiliyor (engel hesaba özel)');
  const r3 = await api.request.post(B + 'api/login/staff', { data: { name: 'Engel A.Ş.', code: await code(), display_name: '  deneme   KİŞİ ' } });
  ok(r3.status() === 429, 'aynı adın büyük/küçük harf ve boşluk farklı yazımı da engelli');

  // Panel: engel listesi ve kaldırma
  await o.click('[data-view=erisim]'); await o.reload(); await o.waitForTimeout(1200);
  ok(await o.locator('text=Engellenen hesaplar').count() === 1, 'panelde "Engellenen hesaplar" bölümü'); ok(await o.locator('.people', { hasText: 'Deneme Kişi' }).count() > 0, 'engellenen hesabın adı listede');
  ok(await o.locator('.people .tag-danger', { hasText: 'Kalıcı' }).count() === 1, 'kalıcı engel etiketi görünüyor');
  await o.locator('text=Engellenen hesaplar').scrollIntoViewIfNeeded(); await o.screenshot({ path: S + '/shots/ban-panel.png' });
  await o.click('[data-action=unban]'); await o.waitForSelector('#confirm[open]'); await o.click('#confirm-yes'); await o.waitForTimeout(600);
  ok(await o.locator('text=Engellenen hesaplar').count() === 0, 'engel kaldırılınca liste boşaldı');
  r = await login(await code()); ok(r[0] === 200, 'engel kaldırıldı: doğru şifreyle giriş yapıldı');
  ok(sql(`SELECT count(*) FROM bans`).includes('0'), 'ceza seviyesi sıfırlandı (kayıt silindi)');

  // Başarılı giriş sayacı sıfırlar
  const api2 = await b.newContext();
  const l2 = async (c) => (await api2.request.post(B + 'api/login/staff', { data: { name: 'Engel A.Ş.', code: c, display_name: 'Sayaç Kişi' } })).status();
  await l2(await bad()); await l2(await bad()); await l2(await bad()); await l2(await code());
  ok(await l2(await bad()) === 401, 'başarılı girişten sonra sayaç sıfırlandı (3 yanlış + doğru + yanlış = engel yok)');

  // Yönetici girişi engeli: personel engelinden ayrı
  const ow = await b.newContext();
  const salt = (await (await ow.request.get(B + 'api/companies/salt?name=' + encodeURIComponent('Engel A.Ş.'))).json()).kdf_salt;
  let ors;
  for (let i = 0; i < 4; i++) ors = await ow.request.post(B + 'api/login/owner', { data: { name: 'Engel A.Ş.', auth_key: Buffer.alloc(32, i + 1).toString('base64') } });
  ok(ors.status() === 429, `yönetici parolası 4 kez yanlış → engel: "${(await ors.json()).error}"`);
  ok((await l2(await code())) === 200, 'yönetici girişi engeli personel girişini etkilemiyor');
  // ana yönetici girişi engelini (sahibi giremezken) bir yönetici de kaldırabilir: burada sahibin açık oturumu var
  await o.reload(); await o.waitForTimeout(1000);
  ok(await o.locator('.people', { hasText: 'Ana yönetici' }).count() > 0, 'ana yönetici girişi engeli listede');
  await b.close();
})();
