// Masaüstü uygulaması: uygulamanın içindeyken "İndir" bağlantıları gizli, normal tarayıcıda görünür (port 8099, test kapısı açık)
const { chromium } = require('playwright'); const U = 'http://localhost:8099';
const ok = (c, m) => { console.log((c ? "GEÇTİ " : "KALDI ") + m); if (!c) process.exitCode = 1; };
const gorunen = (p) => p.evaluate(() => [...document.querySelectorAll('a[href="indir.html"]')].filter((a) => a.offsetParent !== null).length);
(async () => {
  const b = await chromium.launch(); const errs = [];
  // Uygulama: açılış ekranı siteyi ?uygulama=1 ile açar
  const app = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  const p = await app.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(U + '/?uygulama=1'); await p.waitForURL('**/kilit.html**');
  await p.fill('#pw', 'Deneme-Kapi-Parolasi-42'); await p.click('#go'); await p.waitForURL(U + '/?uygulama=1'); await p.waitForTimeout(800);
  ok(await gorunen(p) === 0, 'uygulamada (kapıdan geçince) İndir bağlantıları gizli');
  await p.goto(U + '/'); await p.waitForTimeout(800);
  ok(await gorunen(p) === 0, 'uygulamada işaretsiz açılışta da gizli (hatırlandı)');
  await p.setViewportSize({ width: 390, height: 800 }); await p.click('#nav-menu-btn'); await p.waitForTimeout(400);
  ok(await gorunen(p) === 0, 'telefon menüsünde de gizli');
  // Normal tarayıcı
  const web = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  const w = await web.newPage(); w.on('pageerror', (e) => errs.push(String(e)));
  await w.goto(U + '/'); await w.waitForURL('**/kilit.html**');
  await w.fill('#pw', 'Deneme-Kapi-Parolasi-42'); await w.click('#go'); await w.waitForURL(U + '/'); await w.waitForTimeout(800);
  ok(await gorunen(w) === 2, 'normal tarayıcıda İndir bağlantıları görünüyor (2)');
  console.log('JS hataları', errs); await b.close();
})();
