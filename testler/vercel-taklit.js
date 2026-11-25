// Vercel'in yerel taklidi (yalnızca test için): web/ klasörünü statik sunar, /api/* isteklerini
// vercel.json'daki kuralla Rust fonksiyonuna (/api/kale?__p=...) yönlendirir ve aynı başlıkları ekler.
//   node testler/vercel-taklit.js <port> <fonksiyon-portu>
const http = require('http'), fs = require('fs'), path = require('path');
const [port, fnPort] = process.argv.slice(2).map(Number);
const root = path.join(__dirname, '..', 'web');
const cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'vercel.json'), 'utf8'));
const pageHeaders = Object.fromEntries(cfg.headers[0].headers.map((h) => [h.key, h.value]));
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const m = u.pathname.match(/^\/api\/(.+)$/);
  if (m) {
    if (m[1] !== 'kale') { u.searchParams.set('__p', m[1]); u.pathname = '/api/kale'; }
    const p = http.request({ host: '127.0.0.1', port: fnPort, method: req.method, path: u.pathname + u.search, headers: req.headers }, (r) => {
      res.writeHead(r.statusCode, { ...r.headers, ...pageHeaders, 'cache-control': 'no-store' }); r.pipe(res);
    });
    p.on('error', () => { res.writeHead(502); res.end(); });
    return req.pipe(p);
  }
  let f = path.join(root, decodeURIComponent(u.pathname));
  if (!f.startsWith(root)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404, pageHeaders); return res.end('404'); }
    res.writeHead(200, { ...pageHeaders, 'content-type': types[path.extname(f)] || 'application/octet-stream' }); res.end(d);
  });
}).listen(port, '127.0.0.1');
