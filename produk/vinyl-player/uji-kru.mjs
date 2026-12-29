// Uji mode kru pemutar (?kru=1) dengan data CONTOH (config.js diganti stub, tidak menyentuh database asli).
// Jalankan: python -m http.server 8814 --directory produk, lalu node produk/vinyl-player/uji-kru.mjs http://127.0.0.1:8814
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const base = process.argv[2], port = 9700 + Math.floor(Math.random() * 100);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'uk-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); const errs = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description);
  if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={};').toString('base64') }); };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const tekan = async (key, code = key) => { for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: { ' ': 32, ArrowRight: 39, PageDown: 34 }[key] || 0 }); };
const status = () => ev(`JSON.parse(localStorage.getItem('vinyl-contoh-ruang')||'{}').status`);
const sampai = async (f, ms = 12000) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(150)) if (await f()) return true; return false; }; // tunggu keadaan, bukan detik: laptop bisa sedang sibuk
await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
let gagal = 0; const cek = (n, ok) => { console.log(ok ? 'LULUS' : 'GAGAL', n); if (!ok) gagal++; };
await send('Page.navigate', { url: `${base}/vinyl-player/pemutar/?contoh=1&kru=1` });
cek('contoh tanpa ketik kode → langsung layar mulai', await sampai(() => ev(`document.querySelector('#pasang').hidden && !document.querySelector('#mulai').hidden`)));
await send('Page.navigate', { url: `${base}/vinyl-player/pemutar/?contoh=1&kru=1` }); await sleep(600);
cek('layar mulai tampil dengan teks kru', await sampai(() => ev(`!document.querySelector('#mulai').hidden && /tombol remote/.test(document.querySelector('#mulai-ket').textContent)`)));
cek('tombol di layar panggung disembunyikan (kios)', await ev(`document.body.classList.contains('kios')`));
await tekan(' ');
cek('satu tekan spasi → panggung tampil', await sampai(() => ev(`document.querySelector('#mulai').hidden && !document.querySelector('#panggung').hidden`)));
cek('satu tekan → musik jalan (status playing)', await sampai(async () => (await status()) === 'playing')); await sleep(2500);
await tekan(' '); cek('spasi lagi → jeda', await sampai(async () => (await status()) === 'paused')); await sleep(1200);
const judul1 = await ev(`document.querySelector('#judul').textContent`);
await tekan('PageDown'); cek('PageDown (clicker) → lagu berikutnya', await sampai(async () => (await ev(`document.querySelector('#judul').textContent`)) !== judul1)); await sleep(1200);
await tekan(' '); await sleep(1200);
await send('Page.reload'); await sleep(600);
cek('restart: kode tetap, langsung layar mulai (tanpa ketik kode)', await sampai(() => ev(`document.querySelector('#pasang').hidden && !document.querySelector('#mulai').hidden`)));
for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: 40, y: 40, button: 'left', clickCount: 1 });
cek('restart + 1 ketuk di layar → lanjut main', await sampai(async () => (await status()) === 'playing' && await ev(`!document.querySelector('#panggung').hidden`)));
cek('tanpa error JS', errs.length === 0); if (errs.length) console.log(errs);
chrome.kill(); process.exit(gagal ? 1 : 0);
