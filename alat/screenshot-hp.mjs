// Screenshot halaman seperti di HP (375x812, layar retina), untuk laporan ke pemilik. Dipakai semua produk.
// Pakai:  node alat/screenshot-hp.mjs <url> <folder-hasil> [id-bagian ...]
//   Tanpa id-bagian: satu gambar layar pertama. Dengan id-bagian: satu gambar per bagian (#id di-scroll ke atas layar).
//   Contoh: node alat/screenshot-hp.mjs "http://localhost:8091/serah-terima/?d=contoh-gebyok-asri&pin=123456" produk/serah-terima/screenshot top film album
// Butuh Google Chrome atau Edge terpasang. Tidak butuh paket tambahan (Node 22+ punya WebSocket bawaan).
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, outDir, ...parts] = process.argv.slice(2);
if (!url || !outDir) { console.error('Pakai: node alat/screenshot-hp.mjs <url> <folder-hasil> [id-bagian ...]'); process.exit(1); }
const browsers = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'];
const exe = browsers.find(existsSync);
if (!exe) { console.error('Chrome/Edge tidak ditemukan.'); process.exit(1); }

const profile = mkdtempSync(join(tmpdir(), 'hp-shot-'));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(exe, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

try {
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    await sleep(200);
    target = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((t) => t.type === 'page')).catch(() => null);
  }
  if (!target) throw new Error('Chrome tidak merespons');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let seq = 0; const waiting = new Map();
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const send = (method, params = {}) => new Promise((ok, no) => {
    const id = ++seq; waiting.set(id, (m) => (m.error ? no(new Error(`${method}: ${m.error.message}`)) : ok(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const js = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result.value;

  await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.enable');
  await send('Page.navigate', { url });
  await sleep(3500); // halaman, huruf, dan gambar pertama
  mkdirSync(outDir, { recursive: true });
  const list = parts.length ? parts : ['top'];
  for (const [i, id] of list.entries()) {
    const ok = await js(id === 'top' ? 'scrollTo(0,0),true' : `(()=>{const e=document.getElementById(${JSON.stringify(id)});if(!e||e.hidden)return false;scrollTo(0,e.getBoundingClientRect().top+scrollY);return true})()`);
    if (!ok) { console.log(`- lewati #${id} (tidak ada)`); continue; }
    await sleep(1200); // gambar lazy & animasi
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
    const file = join(outDir, `${String(i + 1).padStart(2, '0')}-${id}.jpg`);
    writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(`- ${file}`);
  }
  const w = await js('[innerWidth, document.documentElement.scrollWidth]');
  if (w[1] > w[0]) console.log(`PERINGATAN: halaman lebih lebar dari layar (${w[1]}px > ${w[0]}px)`);
  ws.close();
} finally {
  chrome.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
