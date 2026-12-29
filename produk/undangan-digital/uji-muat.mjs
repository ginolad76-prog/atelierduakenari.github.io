// Uji muat: semua tema di halaman racik harus tampil, tanpa berkas hilang (404), juga saat Google Fonts tidak menjawab.
// Pakai: node produk/undangan-digital/uji-muat.mjs
// Server kecil sendiri; config.js dikosongkan (mode demo), jadi database asli tidak pernah disentuh.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const akar = dirname(dirname(fileURLToPath(import.meta.url)));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png' };
let hilang = [];
const srv = createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (p.endsWith('/config.js')) { r.writeHead(200, { 'Content-Type': 'text/javascript' }); return r.end('window.UNDANGAN_CONFIG={};'); }
  try { const b = readFileSync(join(akar, normalize(p))); r.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { if (p !== '/favicon.ico') hilang.push(p); r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'um-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 50 && !t; i++) { await tidur(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const tunggu = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (tunggu.has(m.id)) { tunggu.get(m.id)(m.result); tunggu.delete(m.id); } };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; tunggu.set(id, ok); setTimeout(ok, 8000); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true }))?.result?.value;
await send('Page.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 366, height: 820, deviceScaleFactor: 1, mobile: true });
const html = readFileSync(join(akar, 'undangan-digital/racik/index.html'), 'utf8');
const TEMA = [...html.match(/const TEMA = \[(.*?)\];/s)[1].matchAll(/\['([a-z0-9-]+)',/g)].map((m) => m[1]);
let gagal = 0;
const dirTema = join(akar, 'undangan-digital/themes');
const punya = readdirSync(dirTema).filter((x) => existsSync(join(dirTema, x, 'adegan/latar.webp'))).sort().join();
const daftar = [...readFileSync(join(akar, 'undangan-digital/engine/adegan.js'), 'utf8').match(/PUNYA_LATAR = new Set\(\[(.*?)\]/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).sort().join();
if (punya !== daftar) { gagal++; console.log(`  GAGAL PUNYA_LATAR di adegan.js tidak sama dengan isi folder: ${punya}`); }
const buka = async (tema, batas) => {
  hilang = []; const mulai = Date.now();
  await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/undangan-digital/u/?e=contoh-${tema}&u=k7x2` });
  let s; do { await tidur(150); s = await ev(`location.search.includes('contoh-${tema}&')?(document.getElementById('cover')?.hidden===false?'tampil':document.getElementById('failed')?.hidden===false?'gagal':'memuat'):'memuat'`); } while (s === 'memuat' && Date.now() - mulai < batas);
  await tidur(200);
  const ok = s === 'tampil' && !hilang.length; if (!ok) gagal++;
  console.log(`  ${ok ? 'OK   ' : 'GAGAL'} ${tema}: ${s}, ${((Date.now() - mulai) / 1000).toFixed(1)} dtk${hilang.length ? `, hilang ${[...new Set(hilang)].join(' ')}` : ''}`);
};
console.log(`Biasa (${TEMA.length} tema)`);
for (const x of TEMA) await buka(x, 12000);
console.log('Google Fonts tidak menjawab');
// permintaan yang ditahan dan tidak pernah dilanjutkan = server yang diam
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Fetch.enable', { patterns: [{ urlPattern: '*fonts.googleapis.com*' }, { urlPattern: '*fonts.gstatic.com*' }] });
for (const x of ['rumah-kenari', 'gebyok-asri', 'serambi-malam']) await buka(x, 12000);
await send('Browser.close').catch(() => {}); chrome.kill(); srv.close();
console.log(gagal ? `GAGAL ${gagal}` : 'OK semua'); process.exit(gagal ? 1 : 0);
