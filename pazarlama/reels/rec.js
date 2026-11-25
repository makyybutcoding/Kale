// Reels kareleri: node rec.js [dosya.html] [kare-klasörü]   |   ara kareler: node rec.js dosya.html klasör --kareler 1.8,5.8
const { chromium } = require('playwright');
const file = process.argv[2] || 'reel.html', dir = process.argv[3] || 'frames';
const only = process.argv.includes('--kareler') ? process.argv[process.argv.indexOf('--kareler') + 1].split(',').map(Number) : null;
(async () => {
  require('fs').mkdirSync(dir, { recursive: true });
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto('file://' + require('path').resolve(__dirname, file)); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(300);
  const dur = await p.evaluate(() => DURATION); const fps = 30;
  const times = only || Array.from({ length: Math.round(dur * fps) }, (_, i) => i / fps);
  for (let i = 0; i < times.length; i++) {
    await p.evaluate(t => render(t), times[i]);
    await p.screenshot({ path: `${dir}/f${String(i).padStart(4, '0')}.jpg`, type: 'jpeg', quality: 95 });
  }
  console.log('kareler', times.length); await b.close();
})();
