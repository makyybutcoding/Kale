const { chromium } = require('playwright'); const S = process.argv[2], B = 'http://localhost:8094/';
const ok = (c, m) => console.log((c ? 'GEÇTİ ' : 'KALDI ') + m);
(async () => {
  const b = await chromium.launch();
  // Testler Türkçe metinlerle yazıldı: tarayıcı dili Türkçe olsun (site dili tarayıcıdan seçiliyor)
  { const nc = b.newContext.bind(b); b.newContext = (o = {}) => nc({ locale: 'tr-TR', ...o }); } const errs = [];
  const o = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); o.on('pageerror', e => errs.push(String(e)));
  await o.goto(B + 'kayit.html'); await o.fill('#company', 'Kart A.Ş.'); await o.fill('#pass', 'Kart-Parola-2026'); await o.fill('#pass2', 'Kart-Parola-2026');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 30000 }); await o.waitForTimeout(800);
  // 1) 40 karakterlik bölünmez kategori + uzun gövde (arayüzden)
  await o.click('#new-btn'); await o.click('#compose-kind [data-kind=veri]');
  await o.fill('#f-title', 'Uzun kategorili kayıt'); await o.fill('#f-cat', 'K'.repeat(40)); await o.fill('#f-body', 'B'.repeat(3000));
  await o.click('#compose-submit'); await o.waitForTimeout(700);
  // 2) Kategorisi HİÇ olmayan kayıt (API ile; arayüz boş kategoriyi "Genel" diye kaydeder)
  await o.evaluate(async () => {
    const c = await import('/assets/crypto.js');
    const company = document.getElementById('company-name').textContent;
    const dk = c.loadDk(company);
    const payload = await c.encryptItem(dk, 'veri', { title: 'Kategorisiz kayıt', body: 'Eski bir kayıt' });
    const r = await fetch('/api/items', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
    if (!r.ok) throw new Error('kayıt eklenemedi ' + r.status);
  });
  await o.reload(); await o.waitForTimeout(800);
  await o.click('[data-view=veri]'); await o.waitForTimeout(300);
  const measure = async (p) => p.evaluate(() => [...document.querySelectorAll('.record')].map((r) => {
    const over = [...r.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > r.getBoundingClientRect().right + 1).map((e) => e.className || e.tagName);
    return { title: r.querySelector('h4').textContent.slice(0, 20), cardW: Math.round(r.getBoundingClientRect().width), sw: r.scrollWidth, cw: r.clientWidth, over };
  }));
  for (const m of await measure(o)) ok(m.over.length === 0 && m.sw <= m.cw + 1, `masaüstü kart "${m.title}": taşan öğe yok (genişlik ${m.cardW}px${m.over.length ? ', taşanlar: ' + m.over.join(',') : ''})`);
  await o.locator('.record', { hasText: 'Uzun kategorili' }).screenshot({ path: S + '/shots/card-desktop.png' });
  // Arama: kategorisiz kayıt "Genel" ile bulunur; etiketi de "Genel"
  ok(await o.locator('.record', { hasText: 'Kategorisiz kayıt' }).locator('.tag', { hasText: 'Genel' }).count() === 1, 'kategorisiz kayıt "Genel" etiketiyle görünüyor');
  for (const q of ['genel', 'GENEL', 'Genel']) { await o.fill('#v-search', q); await o.waitForTimeout(150); ok(await o.locator('.record', { hasText: 'Kategorisiz kayıt' }).count() === 1, `arama "${q}" kategorisiz kaydı buluyor`); }
  await o.fill('#v-search', '');
  await o.click('.chip:has-text("Genel")'); await o.waitForTimeout(200);
  ok(await o.locator('.record').count() === 1 && await o.locator('.record', { hasText: 'Kategorisiz kayıt' }).count() === 1, '"Genel" filtresi yalnızca kategorisiz kaydı gösteriyor');
  await o.fill('#v-search', 'genel'); await o.waitForTimeout(150);
  ok(await o.locator('.record', { hasText: 'Kategorisiz kayıt' }).count() === 1, '"Genel" filtresi + "genel" araması birlikte çalışıyor');
  const chipOver = await o.evaluate(() => [...document.querySelectorAll('.chip')].some((c) => c.getBoundingClientRect().right > innerWidth));
  ok(!chipOver, 'uzun kategori çipi ekran dışına taşmıyor');
  // Telefon
  const m = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, storageState: await o.context().storageState() })).newPage();
  await m.goto(B + 'panel.html#veri'); await m.waitForTimeout(1000);
  ok(await m.evaluate(() => document.documentElement.scrollWidth) <= 390, 'telefon: veriler sayfası yana taşmıyor');
  for (const r of await measure(m)) ok(r.over.length === 0, `telefon kart "${r.title}": taşan öğe yok${r.over.length ? ' (' + r.over.join(',') + ')' : ''}`);
  await m.locator('.record', { hasText: 'Uzun kategorili' }).locator('h4').tap(); await m.waitForTimeout(400);
  const ro = await m.evaluate(() => { const d = document.querySelector('#reader'); return [...d.querySelectorAll('*')].filter((e) => e.tagName !== 'path' && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.tagName + '.' + (e.className.baseVal ?? e.className) + ' r' + Math.round(e.getBoundingClientRect().right)); });
  ok(ro.length === 0, 'telefon: okuma penceresinde taşan öğe yok ' + JSON.stringify(ro));
  await m.screenshot({ path: S + '/shots/card-reader-mobile.png' });
  console.log('JS hataları:', JSON.stringify(errs)); await b.close();
})();
