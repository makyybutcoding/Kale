const { chromium } = require('playwright'); const fs = require('fs');
const mode = process.argv[2] || 'stills';
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  const errs = []; p.on('pageerror', e => errs.push(String(e)));
  await p.goto('file://' + __dirname + '/tour-built.html'); await p.evaluate(() => Promise.all([document.fonts.ready, window.ready]));
  const dur = await p.evaluate(() => DURATION);
  if (mode === 'stills') {
    for (const t of [0.9, 2.3, 6, 9.5, 14, 19, 25, 30, dur - 0.3]) { await p.evaluate(t => render(t), t); await p.screenshot({ path: `st-${t.toFixed(1)}.png` }); }
    console.log('süre', dur.toFixed(1), errs);
  } else {
    if (!fs.existsSync('out')) fs.mkdirSync('out');
    const fps = 30, n = Math.round(dur * fps);
    for (let i = 0; i < n; i++) { await p.evaluate(t => render(t), i / fps); await p.screenshot({ path: `out/o${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 93 }); }
    console.log('kare', n, errs);
  }
  await b.close();
})();
