const { chromium, devices } = require('playwright'); const S = process.argv[2], B = 'http://localhost:8095/';
const ok = (c, m) => console.log((c ? 'GEÇTİ ' : 'KALDI ') + m);
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = async (lang, opt = {}) => { const c = await b.newContext({ viewport: { width: 1366, height: 900 }, ...opt }); await c.addInitScript((l) => localStorage.setItem('kale.lang', l), lang); const p = await c.newPage(); p.on('pageerror', e => errs.push(lang + ': ' + e)); return p; };
  // Sunucu hataları ekranda çevriliyor mu?
  for (const [lang, rx1, rx2] of [['en', /attempts left/, /blocked for 30 minutes/], ['de', /Noch 2 Versuche|Noch 1 Versuche/, /für 30 Minuten gesperrt/], ['es', /Te quedan/, /durante 30 minutos/]]) {
    const p = await ctx(lang);
    await p.goto(B + 'giris.html'); await p.waitForTimeout(400);
    await p.fill('#s-company', 'Yok Böyle Şirket ' + lang); await p.fill('#s-name', 'Deneme Kişi');
    const msgs = [];
    for (let i = 0; i < 4; i++) { for (const c of await p.locator('#otp input').all()) await c.fill(''); await p.locator('#otp input').first().click(); await p.keyboard.type('123456'); await p.waitForTimeout(500); msgs.push(await p.locator('#staff-error').innerText()); }
    ok(rx1.test(msgs[2]), `${lang}: kalan hak uyarısı çevrildi → "${msgs[2]}"`);
    ok(rx2.test(msgs[3]), `${lang}: engel mesajı çevrildi → "${msgs[3]}"`);
  }
  // Görsel: taşma
  for (const lang of ['en', 'de', 'es']) {
    for (const [name, opt] of [['masaüstü', {}], ['telefon', { ...devices['iPhone 13'] }]]) {
      const p = await ctx(lang, opt);
      for (const page of ['', 'giris.html', 'kayit.html']) {
        await p.goto(B + page); await p.waitForTimeout(700);
        const sw = await p.evaluate(() => document.documentElement.scrollWidth), iw = await p.evaluate(() => innerWidth);
        const clipped = await p.evaluate(() => [...document.querySelectorAll('.btn, .tag, .chip, .segmented button, .nav-links a')].filter((e) => e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== 'visible').map((e) => e.textContent.trim().slice(0, 30)));
        ok(sw <= iw && clipped.length === 0, `${lang} ${name} ${page || 'tanıtım'}: taşma yok${clipped.length ? ' (kesilen: ' + clipped.join(' | ') + ')' : ''}`);
        if (lang === 'de' && page === '') await p.screenshot({ path: `${S}/shots/lang-de-${name}.png` });
      }
    }
  }
  console.log('JS hataları:', JSON.stringify(errs)); await b.close();
})();
