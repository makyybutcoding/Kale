// Şifre sızdı düğmesi, kişiye özel engelleme ve "kod değişince kimse atılmaz" (port 8097)
const { chromium } = require('playwright');
const S = process.argv[2];
const URL0 = 'http://localhost:8097';
const ok = (c, m) => { console.log((c ? 'GEÇTİ ' : 'KALDI ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const page = async (w = 1366) => { const p = await (await b.newContext({ locale: 'tr-TR', viewport: { width: w, height: 900 } })).newPage(); p.on('pageerror', e => errs.push(String(e))); return p; };
  const confirm = async (p) => { await p.waitForSelector('#confirm[open]'); await p.click('#confirm-yes'); await p.waitForTimeout(700); };
  const codeOf = async (p) => { await p.click('[data-action=toggle-code]').catch(() => {}); return (await p.locator('#code-digits').innerText()).replace(/\D/g, ''); };
  const role = async (p) => { await p.reload(); await p.waitForTimeout(1100); return p.url().includes('panel.html') ? p.locator('#me-role').innerText() : 'dışarıda'; };
  const join = async (invite, code, name, w) => {
    const p = await page(w);
    await p.goto(invite); await p.fill('#s-name', name); await p.locator('#otp input').first().click(); await p.keyboard.type(code);
    await p.waitForURL('**/panel.html**', { timeout: 8000 }).catch(() => {}); await p.waitForTimeout(900);
    return p;
  };
  const sql = (q) => require('child_process').execSync(`python3 -c "import sqlite3;c=sqlite3.connect('${S}/kz/kale.db');c.execute(\\"${q}\\");c.commit()"`);

  // Şirket
  const o = await page();
  await o.goto(URL0 + '/kayit.html');
  await o.fill('#company', 'Sızıntı Ltd'); await o.fill('#pass', 'CokGizli-Parola42'); await o.fill('#pass2', 'CokGizli-Parola42');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 20000 }); await o.waitForTimeout(1000);
  await o.click('[data-view=erisim]'); await o.waitForTimeout(400);
  let code = await codeOf(o); const invite = await o.locator('#invite-code').innerText();

  const ali = await join(invite, code, 'Ali Kaya');
  const veli = await join(invite, code, 'Veli Demir');
  const ayse = await join(invite, code, 'Ayşe Yılmaz');
  ok(await role(ali) === 'Personel' && await role(veli) === 'Personel', 'üç personel girdi');

  // 1) Kod kendi kendine değişince (süre dolunca) kimse atılmaz
  sql('update companies set otp_secret = randomblob(32)');
  ok(await role(ali) === 'Personel', 'kod değişti, Ali hâlâ kanalda');
  await o.reload(); await o.waitForTimeout(1000); await o.click('[data-view=erisim]'); await o.waitForTimeout(400);
  code = await codeOf(o);

  // Ayşe'yi yönetici yap
  await o.locator('tr', { hasText: 'Ayşe Yılmaz' }).locator('[data-action=promote]').click(); await confirm(o);
  ok(await role(ayse) === 'Yönetici', 'Ayşe yönetici');

  // 2) Engelle: Veli, 1 gün, şifre de değişsin
  await o.reload(); await o.waitForTimeout(1000); await o.click('[data-view=erisim]'); await o.waitForTimeout(400);
  ok(await o.locator('[data-action=ban]').count() === 3, 'her kişinin yanında "Engelle" var');
  await o.locator('tr', { hasText: 'Veli Demir' }).locator('[data-action=ban]').click();
  await o.waitForSelector('#ban[open]');
  ok(await o.locator('#ban [data-dur="86400"][aria-checked=true]').count() === 1, 'varsayılan süre 1 gün');
  await o.screenshot({ path: S + '/shots/z-ban-dialog.png' });
  await o.click('#ban-yes'); await o.waitForTimeout(900);
  const code2 = await codeOf(o);
  ok(code2 !== code, 'engelle + "şifreyi de değiştir": şifre değişti');
  ok(await role(veli) === 'dışarıda', 'Veli kanaldan çıkarıldı');
  ok(await role(ali) === 'Personel', 'Ali etkilenmedi');
  ok(await o.locator('.people .tag-danger', { hasText: 'Yönetici engelledi' }).count() === 1, 'engellenenler listesinde "Yönetici engelledi"');
  await o.screenshot({ path: S + '/shots/z-erisim-after-ban.png', fullPage: true });

  // Veli yeni şifreyi öğrense bile aynı adla giremez (büyük harf/İ farkıyla da)
  const veli2 = await join(invite, code2, 'VELİ  DEMİR');
  ok(veli2.url().includes('giris.html') && /engellendi/.test(await veli2.locator('body').innerText()), 'Veli yeni şifreyle de giremiyor: "engellendi"');

  // Engeli kaldır -> girebilir
  await o.reload(); await o.waitForTimeout(1000); await o.click('[data-view=erisim]'); await o.waitForTimeout(400);
  await o.click('[data-action=unban]'); await confirm(o);
  const veli3 = await join(invite, code2, 'Veli Demir');
  ok(await role(veli3) === 'Personel', 'engel kaldırılınca Veli girebildi');

  // 3) Yetki sınırları (yönetici Ayşe)
  const sessions = await ayse.evaluate(async () => (await (await fetch('/api/sessions')).json()).sessions);
  const self = sessions.find((x) => x.me);
  const someone = sessions.find((x) => !x.me && x.role === 'staff');
  const st = await ayse.evaluate(async ([id]) => (await fetch(`/api/sessions/${id}/ban`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ duration: 5 }) })).status, [someone.id]);
  ok(st === 400, 'geçersiz engel süresi reddedildi (400)');
  const st2 = await veli3.evaluate(async ([id]) => (await fetch(`/api/sessions/${id}/ban`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ duration: 3600 }) })).status, [self.id]);
  ok(st2 === 403, 'personel kimseyi engelleyemez (403)');
  const st3 = await veli3.evaluate(async () => (await fetch('/api/sessions/lockdown', { method: 'POST' })).status);
  ok(st3 === 403, 'personel "şifre sızdı" düğmesini kullanamaz (403)');
  const st4 = await ayse.evaluate(async () => (await fetch('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rotate_secret: true }) })).status);
  ok(st4 === 200, 'yönetici de şifreyi hemen yenileyebiliyor');
  const st5 = await ayse.evaluate(async () => (await fetch('/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ period: 3600 }) })).status);
  ok(st5 === 403, 'yenilenme sıklığı yalnızca ana yöneticide (403)');

  // 4) Yönetici "şifre sızdı": personel çıkar, yöneticiler kalır
  await ayse.click('[data-view=erisim]'); await ayse.waitForTimeout(400);
  const before = await codeOf(ayse);
  await ayse.click('.leak [data-action=lockdown]'); await confirm(ayse);
  ok(await codeOf(ayse) !== before, 'yönetici basınca şifre değişti');
  ok(await role(ali) === 'dışarıda' && await role(veli3) === 'dışarıda', 'yönetici basınca tüm personel çıktı');
  ok(await role(ayse) === 'Yönetici', 'basan yönetici içeride');

  // 5) Ana yönetici "şifre sızdı": yöneticiler de çıkar, kendisi kalır
  const ali2 = await join(invite, await codeOf(ayse), 'Ali Kaya');
  await o.reload(); await o.waitForTimeout(1000); await o.click('[data-view=erisim]'); await o.waitForTimeout(400);
  await o.screenshot({ path: S + '/shots/z-erisim-leak.png' });
  await o.click('.leak [data-action=lockdown]'); await confirm(o);
  ok(await role(ayse) === 'dışarıda' && await role(ali2) === 'dışarıda', 'ana yönetici basınca yönetici dahil herkes çıktı');
  ok(await role(o) === 'Ana yönetici', 'ana yönetici içeride');
  ok(await o.locator('.people').count() === 0, 'aktif oturum listesi boş');

  // 6) Telefon: pencere ve kart taşmıyor
  const m = await join(invite, await codeOf(o), 'Mehmet Can', 390);
  await o.setViewportSize({ width: 390, height: 844 }); await o.reload(); await o.waitForTimeout(1000);
  await o.click('[data-view=erisim]').catch(async () => { await o.click('#tab-more'); await o.click('[data-view=erisim]'); }); await o.waitForTimeout(500);
  await o.locator('[data-action=ban]').first().click(); await o.waitForSelector('#ban[open]');
  const sw = await o.evaluate(() => document.documentElement.scrollWidth);
  ok(sw <= 390, `telefonda sayfa taşmıyor (${sw}px)`);
  await o.screenshot({ path: S + '/shots/z-ban-mobile.png' });
  await o.click('#ban-no'); await m.close();

  console.log('JS hataları:', JSON.stringify(errs)); ok(errs.length === 0, 'sayfada JS hatası yok');
  await b.close();
})();
