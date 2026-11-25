// Gerçek siteyi telefon boyutunda gezdirip kareleri ve zaman çizelgesini kaydeder.
const { chromium } = require('playwright'); const fs = require('fs');
const OUT = __dirname + '/f'; const BASE = 'http://localhost:8092/';
const timeline = []; let n = 0; let scene = null;
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: 'light', locale: 'tr-TR' });
  const p = await ctx.newPage();
  const hideDock = () => p.addStyleTag({ content: '.demo-dock{display:none!important} *{caret-color:transparent!important}' }).catch(() => {});
  const shot = async (d) => { const file = `f${String(n++).padStart(4, '0')}.jpg`; await p.screenshot({ path: `${OUT}/${file}`, type: 'jpeg', quality: 90 }); timeline.push({ file, d, scene }); };
  const live = async (secs, dt = 0.1) => { for (let i = 0; i < Math.round(secs / dt); i++) { const t0 = Date.now(); await shot(dt); const w = dt * 1000 - (Date.now() - t0); if (w > 0) await p.waitForTimeout(w); } };
  const hold = (d) => shot(d);
  const type = async (sel, text, per = 0.07) => { await p.focus(sel); for (const ch of text) { await p.keyboard.type(ch); await shot(per); } };
  const scroll = async (dy, steps, per = 1 / 30) => { for (let i = 0; i < steps; i++) { await p.evaluate((d) => scrollBy(0, d), dy / steps); await p.waitForTimeout(16); await shot(per); } };
  const tap = async (sel) => { await p.locator(sel).first().tap(); };

  // --- Hazırlık: örnek şirket (çekilmez)
  await p.goto(BASE + 'giris.html'); await p.waitForTimeout(400);
  await p.evaluate(() => { try { localStorage.clear(); } catch {} }); await p.reload(); await p.waitForTimeout(300);
  await p.locator('.demo-dock header').click(); await p.locator('.demo-dock [data-act=seed]').click(); await p.waitForTimeout(4000);
  const invite = p.url(); // örnek kurulum davet bağlantısıyla giriş sayfasını açar

  // --- 1. Tanıtım sitesi
  scene = 'site';
  await p.goto(BASE + 'site.html'); await hideDock(); await p.waitForTimeout(200);
  await live(2.6, 0.1);
  await scroll(1150, 70);
  await hold(0.7);
  await scroll(900, 50);
  await hold(0.6);

  // --- 2. Personel girişi
  scene = 'giris';
  await p.goto(BASE + 'giris.html'); await hideDock(); await p.waitForTimeout(500);
  const code = await p.evaluate(async () => {
    const db = JSON.parse(localStorage.getItem('kale.demo.db')); const co = db.companies[0];
    const key = await crypto.subtle.importKey('raw', Uint8Array.from(atob(co.otp_secret), c => c.charCodeAt(0)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    let c = Math.floor(Date.now() / 1000 / co.period); const msg = new Uint8Array(8); for (let i = 7; i >= 0; i--) { msg[i] = c % 256; c = Math.floor(c / 256); }
    const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg)); const o = mac[31] & 15;
    return String((((mac[o] & 127) << 24) | (mac[o + 1] << 16) | (mac[o + 2] << 8) | mac[o + 3]) % 1e6).padStart(6, '0');
  });
  await p.fill('#s-company', ''); await p.fill('#s-name', ''); await hold(0.6);
  await type('#s-company', 'Claude', 0.08);
  await type('#s-name', 'Ayşe Yılmaz', 0.06);
  await hold(0.3);
  await p.locator('#otp input').first().focus();
  for (const dgt of code.slice(0, 5)) { await p.keyboard.type(dgt); await shot(0.16); }
  // son hane formu kendiliğinden gönderir; sayfa geçişini bekle
  await Promise.all([p.waitForURL('**/panel.html**'), p.keyboard.type(code[5])]);
  await hideDock(); await p.waitForTimeout(700);

  // --- 3. Personel paneli
  scene = 'personel';
  await hold(1.4);
  await scroll(520, 40); await hold(0.5);
  await tap('[data-open]'); await p.waitForTimeout(450); await hold(1.8);
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await tap('.tabbar [data-view=toplanti]'); await p.waitForTimeout(400); await hold(1.3);
  await tap('.tabbar [data-view=veri]'); await p.waitForTimeout(400); await hold(1.3);

  // --- 4. Yönetici paneli
  scene = 'yonetici';
  await p.goto(BASE + 'giris.html#yonetici'); await hideDock(); await p.waitForTimeout(300);
  await p.fill('#o-company', 'Claude'); await p.fill('#o-pass', 'Kale-Demo-2026');
  await p.locator('#owner-form button[type=submit]').tap(); await p.waitForURL('**/panel.html**'); await hideDock(); await p.waitForTimeout(900);
  await live(2.4, 0.1);   // canlı şifre ve geri sayım
  await tap('#new-btn'); await p.waitForTimeout(450); await hold(0.4);
  await type('#f-title', 'Cuma 14:00 genel toplantı', 0.05);
  await p.fill('#f-body', 'Tüm ekip büyük salonda olsun. Çeyrek sonuçlarını konuşacağız.'); await hold(0.6);
  await p.evaluate(() => { const c = document.getElementById('f-imp'); c.scrollIntoView({ block: 'center' }); c.checked = true; }); await hold(0.4);
  await tap('#compose-submit'); await p.waitForTimeout(250); await shot(0.2);
  await p.waitForTimeout(400); await live(0.8, 0.1);
  await tap('.tabbar [data-view=duyuru]'); await p.waitForTimeout(350); await live(1.4, 0.1);

  // --- 5. Ekip ve yetki
  scene = 'ekip';
  await tap('#tab-more'); await p.waitForTimeout(350); await hold(0.7);
  await tap('.side [data-view=erisim]'); await p.waitForTimeout(500); await hold(0.4);
  await p.evaluate(() => document.querySelector('.people').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200); await hold(0.9);
  await tap('[data-action=promote]'); await p.waitForTimeout(400); await hold(1.2);
  await tap('#confirm-yes'); await p.waitForTimeout(500); await live(1.6, 0.1);

  fs.writeFileSync(__dirname + '/timeline.json', JSON.stringify(timeline));
  const dur = timeline.reduce((a, f) => a + f.d, 0);
  console.log('kare', timeline.length, 'süre', dur.toFixed(1), 's');
  await b.close();
})();
