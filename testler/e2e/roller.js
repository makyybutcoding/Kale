const { chromium } = require('playwright');
const S = process.argv[2];
const ok = (c, m) => { console.log((c ? 'GEÇTİ ' : 'KALDI ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  // Testler Türkçe metinlerle yazıldı: tarayıcı dili Türkçe olsun (site dili tarayıcıdan seçiliyor)
  { const nc = b.newContext.bind(b); b.newContext = (o = {}) => nc({ locale: 'tr-TR', ...o }); } const errs = [];
  const page = async () => { const p = await (await b.newContext({ viewport: { width: 1366, height: 900 } })).newPage(); p.on('pageerror', e => errs.push(String(e))); return p; };
  const confirm = async (p) => { await p.waitForSelector('#confirm[open]'); await p.click('#confirm-yes'); await p.waitForTimeout(500); };
  const o = await page();
  await o.goto('http://localhost:8080/kayit.html');
  await o.fill('#company','Deneme A.Ş.'); await o.fill('#pass','CokGizli-Parola42'); await o.fill('#pass2','CokGizli-Parola42');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 20000 }); await o.waitForTimeout(1000);
  for (const t of ['Birinci duyuru', 'İkinci duyuru']) { await o.click('#new-btn'); await o.fill('#f-title', t); await o.fill('#f-body', 'Metin'); await o.click('#compose-submit'); await o.waitForTimeout(600); }
  const code = (await o.locator('#code-digits').innerText()).replace(/\D/g,''); const invite = await o.locator('#invite-code').innerText();

  const s = await page();
  await s.goto(invite); await s.fill('#s-name','Ayşe Yılmaz'); await s.locator('#otp input').first().click(); await s.keyboard.type(code);
  await s.waitForURL('**/panel.html**'); await s.waitForTimeout(1000);
  ok(await s.locator('#me-role').innerText() === 'Personel', 'personel olarak girdi');
  ok(await s.locator('.entry-del').count() === 0, 'personel silme düğmesi görmüyor');
  ok(!(await s.isVisible('#new-btn')), 'personel "Yeni oluştur" görmüyor');

  // Ana yönetici: Ayşe'yi yönetici yapar
  await o.click('[data-view=erisim]'); await o.waitForTimeout(300); await o.reload(); await o.waitForTimeout(1200);
  await o.screenshot({ path: S + '/shots/r-erisim-before.png' });
  await o.click('[data-action=promote]'); await confirm(o);
  ok(await o.locator('.people .tag-brand').count() === 1, 'listede "Yönetici" etiketi çıktı');
  await o.screenshot({ path: S + '/shots/r-erisim-after.png' });

  // Ayşe'nin paneli yenilenince yönetici
  await s.reload(); await s.waitForTimeout(1200);
  ok(await s.locator('#me-role').innerText() === 'Yönetici', 'Ayşe yönetici rolünde');
  ok(await s.isVisible('#new-btn'), 'yönetici "Yeni oluştur" görüyor');
  ok(await s.locator('#code-digits').count() === 1, 'yönetici şirket şifresini görüyor');
  ok(!(await s.isVisible('[data-view=ayarlar]')), 'yönetici Ayarlar\'ı görmüyor');
  await s.click('#new-btn'); await s.fill('#f-title','Yöneticiden duyuru'); await s.fill('#f-body','Merhaba'); await s.click('#compose-submit'); await s.waitForTimeout(700);
  ok(await s.locator('text=Yöneticiden duyuru').count() > 0, 'yönetici duyuru ekledi');
  await s.click('[data-view=duyuru]'); await s.waitForTimeout(300);
  await s.screenshot({ path: S + '/shots/r-admin-duyuru.png' });
  const before = await s.locator('.entry-del').count();
  await s.locator('.entry-del').last().click(); await confirm(s);
  ok(await s.locator('.entry-del').count() === before - 1, 'yönetici listeden doğrudan sildi');
  const promote = await s.evaluate(async () => (await fetch('/api/sessions/0000000000000000/promote', { method: 'POST' })).status);
  ok(promote === 403, 'yönetici başkasını yönetici yapamıyor (403)');

  // "Tüm personeli çıkar" yöneticiyi atmaz
  await o.click('[data-view=genel]'); await o.click('[data-view=erisim]');
  await o.evaluate(async () => fetch('/api/sessions/revoke', { method: 'POST' }));
  await s.reload(); await s.waitForTimeout(1000);
  ok(s.url().includes('panel.html') && await s.locator('#me-role').innerText() === 'Yönetici', 'toplu çıkarmadan sonra yönetici hâlâ içeride');
  const exp = require('./pg')(`SELECT round((max(expires_at) - extract(epoch from now())) / 86400) FROM sessions WHERE role = 'admin'`);
  ok(Number(exp) >= 89, `yönetici oturumu ${exp} gün geçerli (kullandıkça uzuyor)`);

  // Yetkiyi al -> personel; sonra çıkar -> giriş ekranı
  await o.reload(); await o.waitForTimeout(1000);
  await o.click('[data-action=demote]'); await confirm(o);
  await s.reload(); await s.waitForTimeout(1000);
  ok(await s.locator('#me-role').innerText() === 'Personel', 'yetki alındı, Ayşe tekrar personel');
  // Panelde sol üstteki logo oturumdan atmaz: Genel bakış'a döner
  await s.click('.side [data-view=duyuru]'); await s.waitForTimeout(300);
  await s.click('.side .logo'); await s.waitForTimeout(700);
  ok(s.url().includes('panel.html') && await s.locator('.side [data-view=genel][aria-current=page]').count() === 1, 'personel: logoya basınca panelde Genel bakış açıldı (oturum sürüyor)');
  // Oturum açıkken tanıtım sayfası "Panele dön" gösterir
  await s.goto('http://localhost:8080/'); await s.waitForTimeout(1200);
  ok(await s.locator('.nav-actions a[href="panel.html"]').count() === 1, 'oturum açıkken tanıtım sayfasında "Panele dön" var');
  await s.click('.nav-actions a[href="panel.html"]'); await s.waitForURL('**/panel.html**'); await s.waitForTimeout(1000);
  ok(await s.locator('#me-role').innerText() === 'Personel', '"Panele dön" ile aynı oturumla panele dönüldü');
  await o.click('[data-action=kick]'); await confirm(o);
  await s.reload(); await s.waitForTimeout(1200);
  ok(s.url().includes('giris.html'), 'tek kişiyi çıkarma: Ayşe giriş ekranına düştü');
  console.log('JS hataları:', JSON.stringify(errs)); await b.close();
})();
