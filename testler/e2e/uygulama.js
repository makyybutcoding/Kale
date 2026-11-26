// Masaüstü uygulaması: uygulamanın içindeyken "İndir" bağlantıları gizli, normal tarayıcıda görünür (port 8099, test kapısı açık)
const { chromium } = require('playwright'); const U = 'http://localhost:8099';
const ok = (c, m) => { console.log((c ? "GEÇTİ " : "KALDI ") + m); if (!c) process.exitCode = 1; };
const uyari = (p) => p.evaluate(() => !!document.querySelector('.eski-surum'));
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
  ok(await uyari(p), 'sürüm bildirmeyen eski uygulamada (0.1.1) "yeniden kur" uyarısı var');
  ok(await p.evaluate(() => /indir\/KaleSetup\.exe$/.test(document.querySelector('.eski-surum a').href)), 'uyarıdaki bağlantı KaleSetup.exe');
  await p.click('.eski-surum button'); ok(!(await uyari(p)), 'uyarı kapatılabiliyor');
  await p.reload(); await p.waitForTimeout(500); ok(!(await uyari(p)), 'kapatılan uyarı bu oturumda geri gelmiyor');
  // Yeni uygulama (0.2.0+): açılış ekranı sürümünü bildirir, uyarı çıkmaz
  const yeni = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  await yeni.addCookies([{ name: 'kale_test_ok', value: '1', url: U }]);
  const y = await yeni.newPage(); y.on('pageerror', (x) => errs.push(String(x)));
  await y.goto(U + '/?uygulama=1&surum=0.2.0'); await y.waitForTimeout(700);
  ok(await gorunen(y) === 0 && !(await uyari(y)), 'yeni uygulama (0.2.0): İndir gizli, uyarı yok');
  await y.goto(U + '/giris.html'); await y.waitForTimeout(600);
  ok(!(await uyari(y)), 'yeni uygulama: başka sayfada da uyarı yok (sürüm hatırlandı)');
  // Eski uygulama (0.1.0): işaret yok ama Windows'ta tarayıcı kaynağı "http://tauri.localhost" bildirir
  const eski = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  const e = await eski.newPage(); e.on('pageerror', (x) => errs.push(String(x)));
  await e.goto(U + '/', { referer: 'http://tauri.localhost/' }); await e.waitForURL('**/kilit.html**');
  await e.fill('#pw', 'Deneme-Kapi-Parolasi-42'); await e.click('#go'); await e.waitForURL(U + '/'); await e.waitForTimeout(800);
  ok(await gorunen(e) === 0, 'eski uygulama (0.1.0, kaynak tauri.localhost): İndir bağlantıları gizli');
  // Kaynağı başka bir site olan normal ziyaret uygulama sayılmaz
  const baska = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  await baska.addCookies([{ name: 'kale_test_ok', value: '1', url: U }]);
  const bs = await baska.newPage();
  await bs.goto(U + '/', { referer: 'https://tauri.localhost.ornek.com/' }); await bs.waitForTimeout(600);
  ok(await bs.evaluate(() => !document.documentElement.classList.contains('uygulama')), 'benzer adlı başka bir siteden gelen ziyaret uygulama sayılmıyor');
  // Normal tarayıcı
  const web = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 820 } });
  const w = await web.newPage(); w.on('pageerror', (e) => errs.push(String(e)));
  await w.goto(U + '/'); await w.waitForURL('**/kilit.html**');
  await w.fill('#pw', 'Deneme-Kapi-Parolasi-42'); await w.click('#go'); await w.waitForURL(U + '/'); await w.waitForTimeout(800);
  ok(await gorunen(w) === 2, 'normal tarayıcıda İndir bağlantıları görünüyor (2)');
  ok(!(await uyari(w)), 'normal tarayıcıda uyarı yok');
  console.log('JS hataları', errs); await b.close();
})();
