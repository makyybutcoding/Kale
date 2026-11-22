// SVG logolarını PNG'ye çevirir: node brand/png.js
const { chromium } = require('playwright'); const path = require('path');
const B = __dirname;
const jobs = [
  ['kale-profil.svg', 'kale-profil-1080.png', 1080, 1080],
  ['kale-profil.svg', '../web/apple-touch-icon.png', 180, 180],
  ['kale-isaret.svg', 'kale-isaret-512.png', 512, 512],
  ['kale-logo.svg', 'kale-logo.png', null, 400],
  ['kale-logo-beyaz.svg', 'kale-logo-beyaz.png', null, 400],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  await p.goto('file://' + B + '/'); // yerel dosyalara erişebilmek için file:// kökenine geç
  for (const [src, out, w, h] of jobs) {
    const file = 'file://' + path.join(B, src);
    await p.setViewportSize({ width: 2000, height: 1200 });
    await p.setContent(`<html><body style="margin:0;background:transparent"><img id="i" src="${file}" style="display:block;height:${h}px;width:${w ? w + "px" : "auto"}"></body></html>`);
    await p.waitForTimeout(150);
    await p.locator('#i').screenshot({ path: path.join(B, out), omitBackground: true });
    console.log('png:', out);
  }
  await b.close();
})();
