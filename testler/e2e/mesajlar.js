// Mesajlaşma: yazma, yanıtlama, okunmamış rozeti, kendiliğinden yenileme, silme yetkileri, şifreleme, telefon, dil, sel koruması.
// Sunucu: KALE_DATA=<klasör>/km PORT=8096 ./target/debug/kale
const { chromium, devices } = require('playwright'); const { execSync } = require('child_process');
const S = process.argv[2], B = 'http://localhost:8096/';
const ok = (c, m) => { console.log((c ? 'GEÇTİ ' : 'KALDI ') + m); if (!c) process.exitCode = 1; };
(async () => {
  const b = await chromium.launch(); const errs = [];
  const page = async (opt = {}, lang = 'tr') => { const c = await b.newContext({ viewport: { width: 1366, height: 900 }, locale: 'tr-TR', ...opt }); await c.addInitScript((l) => localStorage.setItem('kale.lang', l), lang); const p = await c.newPage(); p.on('pageerror', e => errs.push(String(e))); return p; };
  const confirm = async (p) => { await p.waitForSelector('#confirm[open]'); await p.click('#confirm-yes'); await p.waitForTimeout(500); };
  const o = await page();
  await o.goto(B + 'kayit.html'); await o.fill('#company', 'Mesaj A.Ş.'); await o.fill('#pass', 'Mesaj-Parola-2026'); await o.fill('#pass2', 'Mesaj-Parola-2026');
  await o.click('#next'); await o.check('#ack'); await o.click('#submit'); await o.waitForURL('**/panel.html**', { timeout: 30000 }); await o.waitForTimeout(800);
  const invite = await o.locator('#invite-code').innerText();
  const code = async () => (await (await o.request.get(B + 'api/code')).json()).code;
  const join = async (name, opt, lang) => { const p = await page(opt, lang); await p.goto(invite); await p.fill('#s-name', name); await p.locator('#otp input').first().click(); await p.keyboard.type(await code()); await p.waitForURL('**/panel.html**'); await p.waitForTimeout(700); return p; };
  const ayse = await join('Ayşe Yılmaz'); const mehmet = await join('Mehmet Kaya');

  // 1) Ana yönetici herkese yazar
  await o.click('.side [data-view=mesaj]'); await o.waitForTimeout(300);
  await o.fill('[data-draft=new]', 'Herkese merhaba! Cuma toplantısı 14:00.'); await o.click('[data-action=msg-send][data-parent=""]'); await o.waitForTimeout(700);
  ok(await o.locator('.thread .msg-text', { hasText: 'Herkese merhaba' }).count() === 1, 'ana yönetici mesaj gönderdi');
  // 2) Ayşe görür ve Ctrl+Enter ile yanıtlar
  await ayse.reload(); await ayse.waitForTimeout(700);
  ok(await ayse.locator('.side .js-msg-unread').innerText() === '1', 'Ayşe: okunmamış mesaj rozeti 1');
  await ayse.click('.side [data-view=mesaj]'); await ayse.waitForTimeout(300);
  ok(await ayse.locator('.side .js-msg-unread').isHidden(), 'Ayşe: ekranı açınca rozet kayboldu');
  ok(await ayse.locator('.thread .tag', { hasText: 'Ana yönetici' }).count() === 1, 'yöneticinin mesajında "Ana yönetici" etiketi');
  await ayse.click('[data-action=msg-reply]'); await ayse.fill('[data-draft^=r]', 'Tamam, orada olacağım.'); await ayse.keyboard.press('Control+Enter'); await ayse.waitForTimeout(800);
  ok(await ayse.locator('.replies .msg-text', { hasText: 'orada olacağım' }).count() === 1, 'Ayşe Ctrl+Enter ile yanıtladı');
  // 3) Mehmet: rozet 2, görür, yanıtlar; kendiliğinden yenileme
  await mehmet.reload(); await mehmet.waitForTimeout(700);
  ok(await mehmet.locator('.side .js-msg-unread').innerText() === '2', 'Mehmet: okunmamış rozeti 2 (mesaj + yanıt)');
  await mehmet.click('.side [data-view=mesaj]'); await mehmet.waitForTimeout(300);
  ok(await mehmet.locator('.replies .msg').count() === 1, 'Mehmet konuşmayı yanıtıyla görüyor');
  ok(await mehmet.locator('.replies .msg-del').count() === 0, 'Mehmet başkasının yanıtında silme düğmesi görmüyor');
  await ayse.fill('[data-draft=new]', 'Yeni konu: otopark kartları geldi.'); await ayse.click('[data-action=msg-send][data-parent=""]'); await ayse.waitForTimeout(500);
  await mehmet.waitForTimeout(7500);
  ok(await mehmet.locator('.msg-text', { hasText: 'otopark kartları' }).count() === 1, 'Mehmet yeni mesajı sayfa yenilemeden aldı (~6 sn)');
  // 4) Yetkiler: Mehmet Ayşe'nin mesajını silemez (API)
  const { messages } = await (await mehmet.request.get(B + 'api/messages')).json();
  const ayseReply = messages.find((m) => m.parent_id && !m.mine);
  ok((await mehmet.request.delete(B + 'api/messages/' + ayseReply.id)).status() === 403, 'Mehmet başkasının mesajını silemez (403)');
  // 5) Ayşe kendi yanıtını siler
  await ayse.click('.side [data-view=genel]'); await ayse.click('.side [data-view=mesaj]'); await ayse.waitForTimeout(300);
  await ayse.locator('.replies .msg-del').first().click(); await confirm(ayse);
  ok(await ayse.locator('.replies .msg').count() === 0, 'Ayşe kendi yanıtını sildi');
  // 6) Ana yönetici bir konuşmayı yanıtlarıyla siler
  await mehmet.click('[data-action=msg-reply] >> nth=-1'); await mehmet.fill('[data-draft^=r]', 'Benim kartım nerede?'); await mehmet.keyboard.press('Control+Enter'); await mehmet.waitForTimeout(700);
  await o.click('.side [data-view=genel]'); await o.click('.side [data-view=mesaj]'); await o.waitForTimeout(400);
  const before = await o.locator('.thread').count();
  await o.locator('.thread', { hasText: 'otopark' }).locator('.msg:not(.reply) .msg-del').click(); await confirm(o);
  ok(await o.locator('.thread').count() === before - 1, 'ana yönetici konuşmayı yanıtlarıyla birlikte sildi');
  // 7) Veritabanında içerik şifreli
  const plain = execSync(`python3 -c "import sqlite3;c=sqlite3.connect('${S}/km/kale.db');print(sum(1 for (ct,) in c.execute('select ct from messages') if 'merhaba' in ct.lower() or 'olacağım' in ct))"`).toString().trim();
  ok(plain === '0', 'veritabanında mesaj içeriği düz metin değil');
  // 8) Uzun, boşluksuz mesaj telefonda taşmıyor
  await o.fill('[data-draft=new]', 'X'.repeat(3000)); await o.click('[data-action=msg-send][data-parent=""]'); await o.waitForTimeout(600);
  const tel = await page({ ...devices['iPhone 13'], storageState: await mehmet.context().storageState() });
  await tel.goto(B + 'panel.html#mesaj'); await tel.waitForTimeout(1000);
  ok(await tel.locator('.tabbar [data-view=mesaj]').isVisible(), 'telefon: alt menüde Mesajlar sekmesi');
  ok(await tel.evaluate(() => document.documentElement.scrollWidth) <= 390, 'telefon: mesajlar sayfası taşmıyor');
  await tel.screenshot({ path: S + '/shots/mesaj-telefon.png' });
  // 9) İngilizce
  const en = await page({ storageState: await mehmet.context().storageState() }, 'en');
  await en.goto(B + 'panel.html#mesaj'); await en.waitForTimeout(1000);
  ok(await en.locator('h2', { hasText: 'Messages' }).count() === 1 && await en.locator('[data-action=msg-send]', { hasText: 'Send' }).count() === 1, 'İngilizce: "Messages" ve "Send"');
  ok(await en.locator('.msg-text', { hasText: 'Herkese merhaba' }).count() === 1, 'İngilizce: kullanıcının yazdığı mesaj çevrilmeden duruyor');
  // 10) Sel koruması: dakikada 20 mesaj
  let last = 200;
  for (let i = 0; i < 21; i++) { last = (await mehmet.request.post(B + 'api/messages', { data: { iv: 'AAAAAAAAAAAAAAAA', ct: Buffer.alloc(40, i).toString('base64') } })).status(); }
  ok(last === 429, 'aynı dakikada 21. mesaj reddedildi (429)');
  console.log('JS hataları:', JSON.stringify(errs)); await b.close();
})();
