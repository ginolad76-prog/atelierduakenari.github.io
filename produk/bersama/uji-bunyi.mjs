// Uji bunyi.js (pakai: server lokal di 127.0.0.1:8790 menyajikan folder produk/, lalu `node produk/bersama/uji-bunyi.mjs`).
// Checks bunyi.js: silent before a touch, plays after, mute remembered, quiet while [data-bunyi-diam] is shown, iPhone switch path.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9900 + Math.floor(Math.random() * 50);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ub-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); const errs = [];
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={};').toString('base64') });
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description); };
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const klik = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
await send('Runtime.enable'); await send('Page.enable'); await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
await send('Page.navigate', { url: 'http://127.0.0.1:8790/telepon-pesan-suara/?e=contoh-rumah-kenari' }); await sleep(2500);
// count oscillators started
await ev(`window.__n=0; const P=AudioScheduledSourceNode.prototype, s=P.start; P.start=function(...a){window.__n++; return s.apply(this,a)}; true`);
const ok = (c, m) => { console.log((c ? 'OK   ' : 'GAGAL ') + m); if (!c) process.exitCode = 1; };
await ev(`document.dispatchEvent(new CustomEvent('dk-umpan',{detail:'ketuk'}))`);
ok(await ev('window.__n') === 0, 'tidak berbunyi sebelum disentuh');
const b = await ev(`(()=>{document.querySelector('[data-bunyi]').scrollIntoView({block:'center'});const r=document.querySelector('[data-bunyi]').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2, document.querySelector('[data-bunyi]').getAttribute('aria-pressed')]})()`);
ok(b[2] === 'false', 'tombol bisu awalnya: bunyi nyala');
const q = await ev(`(()=>{const r=document.querySelector('#queue-btn').getBoundingClientRect();return [r.x+5,r.y+r.height/2]})()`);
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: q[0], y: q[1] }] }).catch(() => {});
await klik(...b.slice(0, 2)); await sleep(150); // mute button tap: tick from pointerdown, then muted
const n1 = await ev('window.__n');
ok(n1 > 0, `ketukan pertama berbunyi (${n1} nada)`);
ok(await ev(`localStorage.getItem('dk-bunyi')`) === '0', 'bisu tersimpan di localStorage');
ok(await ev(`document.querySelector('[data-bunyi]').getAttribute('aria-pressed')`) === 'true', 'aria-pressed = true saat bisu');
await ev(`document.dispatchEvent(new CustomEvent('dk-umpan',{detail:'sukses'}))`);
ok(await ev('window.__n') === n1, 'bisu: sukses tidak berbunyi');
await send('Page.reload'); await sleep(2500);
ok(await ev(`document.querySelector('[data-bunyi]').getAttribute('aria-pressed')`) === 'true', 'bisu diingat setelah muat ulang');
await ev(`localStorage.setItem('dk-bunyi','1'); window.__n=0; const P=AudioScheduledSourceNode.prototype, s=P.start; P.start=function(...a){window.__n++; return s.apply(this,a)}; true`);
await send('Page.reload'); await sleep(2500);
await ev(`window.__n=0; const P=AudioScheduledSourceNode.prototype, s=P.start; P.start=function(...a){window.__n++; return s.apply(this,a)}; true`);
await klik(5, 5); // touch the page somewhere neutral
await ev(`document.querySelector('[data-screen="record"]').hidden=false`);
const n2 = await ev('window.__n');
await ev(`document.dispatchEvent(new CustomEvent('dk-umpan',{detail:'sukses'}))`);
ok(await ev('window.__n') === n2, 'diam saat layar rekam tampil (data-bunyi-diam)');
await ev(`document.querySelector('[data-screen="record"]').hidden=true`);
await ev(`document.dispatchEvent(new CustomEvent('dk-umpan',{detail:'jepret'}))`);
ok(await ev('window.__n') > n2, 'bunyi jepret jalan saat tidak merekam');
ok(!errs.length, 'tanpa error: ' + errs.join(' | '));
chrome.kill(); process.exit();
