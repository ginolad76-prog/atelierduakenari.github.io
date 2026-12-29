// Capture the cover and the opening animation of one sample on a phone-sized headless Chrome.
// Usage: node potret-buka.mjs <slug> <out_dir> [width] [height]   (local server on 127.0.0.1:8790 serves produk/)
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [slug = 'contoh-gebyok-asri', out = join(tmpdir(), 'potret-buka'), lebar = '375', tinggi = '812'] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const port = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'pb-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); const errs = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={};').toString('base64') });
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errs.push(m.params.entry.text + ' ' + (m.params.entry.url || ''));
};
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
await send('Runtime.enable'); await send('Log.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
await send('Emulation.setDeviceMetricsOverride', { width: +lebar, height: +tinggi, deviceScaleFactor: 2, mobile: true });
await send('Page.navigate', { url: `http://127.0.0.1:8790/undangan-digital/u/?e=${slug}&u=k7x2` });
await sleep(4500);
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 }); writeFileSync(join(out, name + '.jpg'), Buffer.from(r.data, 'base64')); };
await shot('a-sampul');
const t0 = Date.now();
await ev(`document.getElementById('open').click()`);
for (const [ms, name] of [[450, 'b-pintu-tutup'], [1250, 'c-pintu-buka'], [2300, 'd-kamera'], [3500, 'e-judul']]) { await sleep(Math.max(0, ms - (Date.now() - t0))); await shot(name); }
await sleep(2500);
await ev(`document.querySelectorAll('.dlg-next,button').forEach(b=>{if(/Lanjut|Lewati/.test(b.textContent))b.click()})`); await sleep(900);
await shot('f-pembuka');
console.log(errs.length ? 'ERROR: ' + errs.join(' | ') : 'ok', out);
chrome.kill(); process.exit(0);
