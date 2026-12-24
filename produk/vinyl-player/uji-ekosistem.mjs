// Jalankan: python -m http.server 8813 --directory produk, lalu node produk/vinyl-player/uji-ekosistem.mjs http://127.0.0.1:8813 ajakan.jpg (config.js diganti stub, tidak menyentuh database asli).
// Uji: ?e= dan ?acara= sama-sama terbaca; ajakan website tampil (contoh) dan hilang bila kredit === false.
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const base = process.argv[2], out = process.argv[3], port = 9800 + Math.floor(Math.random() * 100);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ue-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map();
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={SUPABASE_URL:"http://127.0.0.1:1",SUPABASE_ANON_KEY:"x"};').toString('base64') }); };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
await send('Page.enable'); await send('Runtime.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
let gagal = 0; const cek = (nama, ok) => { console.log(ok ? 'LULUS' : 'GAGAL', nama); if (!ok) gagal++; };
for (const [q, harap] of [['?e=Budi-Ani&k=1', 'budi-ani'], ['?acara=lama&k=1', 'lama'], ['?acara=a&e=b', 'a'], ['', '']]) {
  await send('Page.navigate', { url: `${base}/vinyl-player/${q}` }); await sleep(900);
  cek(`slug ${q || '(kosong)'} → "${harap}"`, (await ev(`import('./bersama/api.js').then(m=>m.slug)`)) === harap);
}
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `${base}/vinyl-player/?contoh=1` }); await sleep(2500);
const a = await ev(`(()=>{const a=document.querySelector('#kredit a'); const b=a.getBoundingClientRect(); return {tampil:!document.querySelector('#kredit').hidden, href:a.href, tinggi:b.height, lebar:document.documentElement.scrollWidth}})()`);
cek('ajakan tampil di contoh', a.tampil); cek('menuju website ?dari=lagu-acara', a.href.endsWith('/website/?dari=lagu-acara')); cek('sasaran ketuk ≥ 44px', a.tinggi >= 44); cek('tidak meluber', a.lebar === 375);
await ev(`window.scrollTo(0, 1e5)`); await sleep(300);
writeFileSync(out, Buffer.from((await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 })).data, 'base64'));
const src = await fetch(`${base}/vinyl-player/tamu.js`).then((r) => r.text());
cek('kredit === false menyembunyikan ajakan', /\$\("#kredit"\)\.hidden = ev\.kredit === false/.test(src));
chrome.kill(); process.exit(gagal ? 1 : 0);
