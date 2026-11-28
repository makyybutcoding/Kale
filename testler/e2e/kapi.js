// İsteğe bağlı test kapısı (port 8098; Kale herkese açık, kapı varsayılan kapalı). Sunucu şu ortamla başlatılır:
//   KALE_TEST_GATE=1 KALE_TEST_PASSWORD_HASH=$(echo 'Deneme-Kapi-Parolasi-42' | kale test-parolasi)
const { chromium } = require('playwright');
const S = process.argv[2];
const U = 'http://localhost:8098';
const PAROLA = 'Deneme-Kapi-Parolasi-42';
const ok = (c, m) => { console.log((c ? 'GEÇTİ ' : 'KALDI ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const ctx = await b.newContext({ locale: 'tr-TR', viewport: { width: 1280, height: 860 } });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(String(e)));
  const sunucuyaGiden = []; ctx.on('request', (r) => sunucuyaGiden.push(r.url() + ' ' + (r.postData() || '')));

  // Kapı açıkken de sayfalar açılır; parolasız ilk API isteğinde sayfa kapıya yönlenir, API 401
  await p.goto(U + '/giris.html#davet=ornek'); await p.waitForTimeout(600);
  ok(p.url().endsWith('/giris.html#davet=ornek'), 'kapı açıkken sayfa açılıyor (yönlendirme ilk API isteğinde)');
  await p.fill('#s-company', 'Kapı Şirketi'); await p.fill('#s-name', 'Deneme Kişi');
  await p.locator('#otp input').first().click(); await p.keyboard.type('123456');
  await p.waitForURL('**/kilit.html**');
  ok(p.url().includes('kilit.html#r='), 'parolasız ziyaretçi kapı sayfasına yönlendi (dönüş adresi # içinde)');
  ok(decodeURIComponent(p.url()).includes('/giris.html#davet=ornek'), 'dönüş adresi davet (#) kısmıyla saklandı');
  const r1 = await p.evaluate(async () => { const r = await fetch('/api/companies/salt?name=x'); return [r.status, await r.json()]; });
  ok(r1[0] === 401 && r1[1].test_kapisi === true, 'parolasız API isteği reddedildi (401)');
  const cookieTrick = await p.evaluate(async () => { document.cookie = 'kale_test_ok=1; path=/'; const r = await fetch('/api/me'); document.cookie = 'kale_test_ok=; path=/; max-age=0'; return r.status; });
  ok(cookieTrick === 401, 'tarayıcıdaki işaret çerezini elle koymak API\'yi açmıyor');
  await p.waitForTimeout(500);
  await p.screenshot({ path: S + '/shots/kapi-masaustu.png' });

  // Yanlış parola
  await p.fill('#pw', 'yanlis-parola'); await p.click('#go'); await p.waitForTimeout(800);
  ok(!(await p.isHidden('#err')) && /hatalı/.test(await p.locator('#err').innerText()), 'yanlış parola: "Test parolası hatalı."');
  ok(p.url().includes('kilit.html'), 'yanlış parolayla kapıda kalındı');

  // Doğru parola → dönüş adresine
  await p.fill('#pw', PAROLA); await p.click('#go');
  await p.waitForURL('**/giris.html#davet=ornek', { timeout: 8000 }).catch(() => {});
  ok(p.url().endsWith('/giris.html#davet=ornek'), 'doğru parola: davet bağlantısına (# dahil) geri dönüldü');
  const cookies = await ctx.cookies();
  const c = cookies.find((x) => x.name === 'kale_test');
  ok(c && c.httpOnly, 'kapı çerezi HttpOnly (sayfa betikleri okuyamaz)');
  ok(!sunucuyaGiden.some((x) => /davet(=|%3D)/i.test(x)), 'davet anahtarı (#davet=) hiçbir istekle sunucuya gitmedi');
  // Girişten sonra: başka siteye yönlendirme denemeleri (gizli sekme / satır sonu karakterleriyle) bu sitede kalır
  for (const r of ['/\t/ornek.com', '/\n/ornek.com', '//ornek.com', 'https://ornek.com']) {
    const y = await ctx.newPage();
    await y.route(/ornek\.com/, (rt) => rt.abort());
    await y.goto(U + '/kilit.html#r=' + encodeURIComponent(r)); await y.waitForTimeout(900);
    ok(y.url().startsWith(U), `yönlendirme "${JSON.stringify(r)}" bu sitede kaldı (${y.url().replace(U, '')})`);
    await y.close();
  }
  const r2 = await p.evaluate(async () => (await fetch('/api/companies/salt?name=x')).status);
  ok(r2 === 200, 'parola girildikten sonra API çalışıyor');

  // Uygulama uçtan uca çalışıyor: şirket aç
  await p.goto(U + '/kayit.html'); await p.waitForTimeout(400);
  ok(p.url().endsWith('/kayit.html'), 'parola hatırlandı: kayıt sayfası doğrudan açıldı');
  await p.fill('#company', 'Kapı Testi'); await p.fill('#pass', 'CokGizli-Parola42'); await p.fill('#pass2', 'CokGizli-Parola42');
  await p.click('#next'); await p.check('#ack'); await p.click('#submit');
  await p.waitForURL('**/panel.html**', { timeout: 20000 }).catch(() => {});
  ok(p.url().includes('panel.html'), 'kapıdan sonra şirket açılıp panele girildi');

  // Kapı çerezi silinince (ör. süresi dolunca) API kapıya geri yollar
  await ctx.clearCookies({ name: 'kale_test' });
  // Yenileme sırasında panel 401 alıp kapıya yönlendirir; bu yönlendirme yenilemeyi "kesebilir" (beklenen)
  await p.reload().catch(() => {});
  await p.waitForURL('**/kilit.html**', { timeout: 10000 }).catch(() => {});
  ok(p.url().includes('kilit.html'), 'kapı çerezi gidince sayfa kapıya döndü');

  // Telefon görünümü ve taşma
  const m = await (await b.newContext({ locale: 'tr-TR', viewport: { width: 375, height: 740 }, deviceScaleFactor: 2 })).newPage();
  await m.goto(U + '/kilit.html'); await m.waitForTimeout(700);
  const sw = await m.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 375, `telefonda taşma yok (${sw}px)`);
  await m.screenshot({ path: S + '/shots/kapi-telefon.png' });
  const k = await (await b.newContext({ locale: 'en-GB', colorScheme: 'dark', viewport: { width: 1280, height: 860 } })).newPage();
  await k.goto(U + '/kilit.html'); await k.waitForTimeout(800);
  ok(/Kale test gate/.test(await k.locator('h1').innerText()), 'İngilizce çeviri: "Kale test gate"');
  await k.screenshot({ path: S + '/shots/kapi-koyu-en.png' });

  // Kaba kuvvet yavaşlatması: 20 denemeden sonra 429
  const codes = await m.evaluate(async () => {
    const out = [];
    for (let i = 0; i < 22; i++) out.push((await fetch('/api/test-kapisi', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"parola":"x' + i + '"}' })).status);
    return out;
  });
  ok(codes.includes(429), 'çok deneme yavaşlatılıyor (429)');

  console.log('JS hataları', JSON.stringify(errs)); ok(errs.length === 0, 'sayfada JS hatası yok');
  await b.close();
})();
