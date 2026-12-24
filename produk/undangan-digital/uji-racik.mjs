// Uji halaman racik di lima lebar layar: pilihan langsung terlihat, tidak tertutup pratinjau, bisa diklik, dan pratinjau muat di layar.
// Pakai: node produk/undangan-digital/uji-racik.mjs [folder-potret]
// Server kecil sendiri; config.js dikosongkan (mode demo), jadi database asli tidak pernah disentuh.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, extname, dirname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const akar = dirname(dirname(fileURLToPath(import.meta.url)));
const out = process.argv[2] || join(tmpdir(), 'uji-racik'); mkdirSync(out, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg' };
const srv = createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  if (p.endsWith('/config.js')) { r.writeHead(200, { 'Content-Type': 'text/javascript' }); return r.end('window.UNDANGAN_CONFIG={};'); }
  try { const b = readFileSync(join(akar, normalize(p))); r.writeHead(200, { 'Content-Type': MIME[extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
});
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ur-'))}`, 'about:blank'], { stdio: 'ignore' });
const tidur = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await tidur(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const tunggu = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (tunggu.has(m.id)) { tunggu.get(m.id)(m.result); tunggu.delete(m.id); } };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; tunggu.set(id, ok); setTimeout(ok, 8000); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.value;
const klik = async (cari) => {
  const p = await ev(`(()=>{const e=${cari};if(!e)return null;const r=e.getBoundingClientRect();return[r.x+r.width/2,r.y+r.height/2]})()`); if (!p) return;
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: p[0], y: p[1], button: 'left', clickCount: 1 });
  await tidur(700);
};
const potret = async (n) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(join(out, `${n}.jpg`), Buffer.from(r.data, 'base64')); };
const LIHAT = 'const lihat=(e)=>{if(!e)return false;const r=e.getBoundingClientRect();return r.top>=-1&&r.left>=-1&&r.bottom<=innerHeight+1&&r.right<=innerWidth+1&&r.width>0&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};';
let gagal = 0;
const cek = (ok, apa) => { if (!ok) gagal++; console.log(`  ${ok ? 'OK   ' : 'GAGAL'} ${apa}`); };
await send('Page.enable');
for (const [w, h] of [[360, 740], [600, 650], [768, 650], [1024, 650], [1366, 650], [480, 650], [900, 650]]) {
  console.log(`${w}x${h}`);
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/undangan-digital/racik/` });
  await tidur(2500); await potret(`${w}-awal`);
  cek(await ev(`(()=>{${LIHAT}return lihat(document.getElementById('tema'))&&lihat(document.querySelector('#palet button'))})()`), 'pilihan tema dan warna terlihat saat halaman dibuka');
  cek(await ev('document.documentElement.scrollWidth<=innerWidth'), 'tidak melebar');
  const T = `document.querySelector('[data-k="kartu"] [data-v="kaca"]')`;
  await ev(`${T}.scrollIntoView({block:'center',behavior:'instant'})`); await tidur(300);
  cek(await ev(`(()=>{${LIHAT}return [...document.querySelectorAll('[data-k="kartu"] button')].every(lihat)})()`), 'pilihan di tengah halaman tidak tertutup');
  await klik(T); cek(await ev(`${T}.getAttribute('aria-pressed')==='true'`), 'pilihan bisa diklik'); await potret(`${w}-tengah`);
  if (w < 560) {
    await klik(`document.querySelector('a[href="#pratinjau"]')`); await tidur(500);
    cek(await ev(`(()=>{${LIHAT}return lihat(document.querySelector('.hp'))})()`), 'tombol Lihat pratinjau membawa ke pratinjau utuh'); await potret(`${w}-pratinjau`);
    await klik(`document.querySelector('a[href="#pilihan"]')`); await tidur(500);
    cek(await ev(`(()=>{${LIHAT}return lihat(document.getElementById('tema'))})()`), 'tombol Ubah pilihan membawa kembali');
  } else cek(await ev(`(()=>{${LIHAT}return lihat(document.querySelector('.hp'))&&lihat(document.getElementById('salin'))})()`), 'pratinjau dan tombol pesan utuh di samping pilihan');
  await ev('localStorage.clear()');
}
await send('Browser.close').catch(() => {}); chrome.kill(); srv.close();
console.log(gagal ? `GAGAL ${gagal}` : `OK semua. Potret: ${out}`); process.exit(gagal ? 1 : 0);
