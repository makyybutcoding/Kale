const { chromium } = require('playwright'); const S = process.argv[2], B = 'http://localhost:8093/';
const ok = (c, m) => console.log((c ? 'GEÇTİ ' : 'KALDI ') + m);
(async () => {
  const b = await chromium.launch();
  // Testler Türkçe metinlerle yazıldı: tarayıcı dili Türkçe olsun (site dili tarayıcıdan seçiliyor)
  { const nc = b.newContext.bind(b); b.newContext = (o = {}) => nc({ locale: 'tr-TR', ...o }); } const errs = [];
  const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } }); const o = await ctx.newPage(); o.on('pageerror', e => errs.push(String(e)));
  await o.goto(B + 'kayit.html'); await o.fill('#company', 'Düzeltme A.Ş.'); await o.fill('#pass', 'Duzeltme-Parola-26'); await o.fill('#pass2', 'Duzeltme-Parola-26');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 30000 }); await o.waitForTimeout(800);
  const compose = async (kind, fill) => { await o.click('#new-btn'); await o.click(`#compose-kind [data-kind=${kind}]`); await fill(); await o.click('#compose-submit'); await o.waitForTimeout(600); };
  await compose('toplanti', async () => { await o.fill('#f-title', 'Gelecek toplantı'); });
  await compose('veri', async () => { await o.fill('#f-title', 'Banka bilgisi'); await o.fill('#f-cat', 'Finans'); await o.fill('#f-body', 'IBAN: TR00 0000'); });
  await compose('veri', async () => { await o.fill('#f-title', 'U'.repeat(140)); await o.fill('#f-body', 'X'.repeat(5000)); });
  await compose('duyuru', async () => { await o.fill('#f-title', 'W'.repeat(140)); await o.fill('#f-body', 'Z'.repeat(5000)); });
  await o.click('[data-view=toplanti]'); await o.waitForTimeout(300);
  ok(await o.locator('.entry', { hasText: 'Gelecek toplantı' }).count() === 1, 'gelecek toplantı yalnızca bir kez listeleniyor (geçmişte yok)');
  ok(await o.locator('.section-title', { hasText: 'Geçmiş toplantılar' }).count() === 0, '"Geçmiş toplantılar" bölümü boş olduğu için görünmüyor');
  await o.click('[data-view=veri]'); await o.waitForTimeout(300);
  for (const q of ['iban', 'IBAN', 'İBAN', 'ıban']) { await o.fill('#v-search', q); await o.waitForTimeout(150); ok(await o.locator('.record', { hasText: 'Banka bilgisi' }).count() === 1, `arama "${q}" → "IBAN" bulundu`); }
  await o.fill('#v-search', '');
  // okuma penceresinden silme: Vazgeç'te pencere açık kalmalı
  await o.click('[data-view=duyuru]'); await o.waitForTimeout(200); await o.locator('[data-open]').first().click(); await o.waitForTimeout(300);
  await o.click('#reader-foot [data-action=delete]'); await o.waitForSelector('#confirm[open]'); await o.click('#confirm-no'); await o.waitForTimeout(200);
  ok(await o.evaluate(() => document.getElementById('reader').open), 'okuma penceresinde "Vazgeç" sonrası pencere açık kalıyor');
  await o.keyboard.press('Escape');
  const invite = await (async () => { await o.click('[data-view=genel]'); await o.waitForTimeout(300); return o.locator('#invite-code').innerText(); })();
  const code = (await (await o.request.get(B + 'api/code')).json()).code;

  // Telefon: taşma yok
  const m = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = await m.newPage(); p.on('pageerror', e => errs.push(String(e)));
  await p.goto(invite); await p.fill('#s-name', 'Telefon Kişi'); await p.locator('#otp input').first().click(); await p.keyboard.type(code); await p.waitForURL('**/panel.html**'); await p.waitForTimeout(800);
  for (const v of ['genel', 'duyuru', 'toplanti', 'veri']) {
    await p.locator(`.tabbar [data-view=${v}]`).tap(); await p.waitForTimeout(300);
    ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, `telefon "${v}" sayfası taşmıyor`);
  }
  await p.locator('.tabbar [data-view=duyuru]').tap(); await p.waitForTimeout(200); await p.locator('[data-open]').first().tap(); await p.waitForTimeout(400);
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'telefon: uzun duyuruyu okurken taşma yok');
  await p.screenshot({ path: S + '/shots/fix-reader.png' });
  const r = await p.locator('#reader-close').boundingBox(); ok(r.height >= 44, `okuma penceresi kapatma düğmesi ${r.height}px`);
  await p.keyboard.press('Escape');

  // Yanlış anahtar kaydedilmiyor
  const n = await b.newContext(); const q = await n.newPage();
  await q.goto(B + 'giris.html'); await q.fill('#s-company', 'Düzeltme A.Ş.'); await q.fill('#s-name', 'Anahtarsız Kişi');
  await q.locator('#otp input').first().click(); await q.keyboard.type(code); await q.waitForURL('**/panel.html**'); await q.waitForTimeout(700);
  const wrong = invite.replace(/\.([A-Za-z0-9_-]+)$/, (_, k) => '.' + 'A'.repeat(k.length));
  await q.fill('#key-input', wrong); await q.click('#key-form button[type=submit]'); await q.waitForTimeout(600);
  ok(await q.locator('#key-form').count() === 1 && await q.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('kale.dk.')).length) === 0, 'yanlış anahtar reddedildi ve cihaza kaydedilmedi');
  await q.fill('#key-input', invite); await q.click('#key-form button[type=submit]'); await q.waitForTimeout(800);
  ok(await q.locator('#key-form').count() === 0, 'doğru anahtar kabul edildi');

  // Tanıtım: telefonda menü
  await p.goto(B); await p.waitForTimeout(500);
  await p.locator('#nav-menu-btn').tap(); await p.waitForTimeout(200);
  ok(await p.locator('#nav-links').isVisible(), 'telefonda menü düğmesi menüyü açıyor');
  await p.screenshot({ path: S + '/shots/fix-menu.png' });
  await p.locator('#nav-links a[href="#fiyat"]').tap(); await p.waitForTimeout(600);
  ok(!(await p.locator('#nav-links').isVisible()), 'bağlantıya dokununca menü kapanıyor');
  ok(await p.evaluate(() => document.documentElement.scrollWidth) <= 390, 'tanıtım sayfası taşmıyor');
  console.log('JS hataları:', JSON.stringify(errs)); await b.close();
})();
