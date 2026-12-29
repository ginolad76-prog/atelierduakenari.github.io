// Tes polaroid bagikan + ajakan + dinding TV, di Chrome headless. config.js diganti kosong (tidak menyentuh database asli).
// Jalankan dari akar repo: python -m http.server 8798  lalu  node produk/qr-digicam/uji-bagi.mjs [http://127.0.0.1:8798]
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const BASE = process.argv[2] || 'http://127.0.0.1:8798';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function buka(url, w, h, expr) {
  const port = 9700 + Math.floor(Math.random() * 90);
  const cr = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'uji-'))}`, 'about:blank'], { stdio: 'ignore' });
  try {
    let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
    const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
    let seq = 0; const wait = new Map();
    const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
      if (m.method === 'Fetch.requestPaused') send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: 200,
        responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }], body: Buffer.from('window.UNDANGAN_CONFIG={};').toString('base64') });
    };
    await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }] });
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 });
    await send('Page.navigate', { url }); await sleep(2500);
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  } finally { cr.kill(); }
}

// 1. Polaroid: jepretan polos dapat tepi kartu (lebih besar dari 3:4), file JPEG, status tampil; ajakan terlihat.
const p = await buka(`${BASE}/produk/qr-digicam/?e=contoh-gebyok-asri&uji=1&layar=album`, 390, 844, `(async () => {
  for (let i = 0; i < 50 && document.querySelectorAll('#album-grid img').length < 5; i++) await new Promise((r) => setTimeout(r, 200));
  await Promise.all([...document.querySelectorAll('#album-grid img')].map((i) => i.decode()));
  navigator.canShare = () => true; navigator.share = async ({ files }) => { window._f = files[0]; };
  const polos = [...document.querySelectorAll('#album-grid img')].find((i) => Math.abs(i.naturalWidth / i.naturalHeight - 0.75) < 0.01);
  polos.closest('button').click(); await new Promise((r) => setTimeout(r, 200));
  document.querySelector('#lb-share').click(); await new Promise((r) => setTimeout(r, 1500));
  const b = await createImageBitmap(window._f);
  return { type: window._f.type, name: window._f.name, w: b.width, h: b.height, src: [polos.naturalWidth, polos.naturalHeight],
    status: document.querySelector('#lb-status').textContent, ajak: !document.querySelector('#ajak').hidden };
})()`);
assert.equal(p.type, 'image/jpeg');
assert.match(p.name, /^polaroid-contoh-gebyok-asri-/);
assert.ok(p.w > p.src[0] && p.h > p.src[1], 'polaroid punya tepi');
assert.match(p.status, /Terkirim/);
assert.ok(p.ajak, 'ajakan Dua Kenari terlihat di rol film');

// 2. TV: dinding "Baru tiba" maks 4 foto, QR mengarah ke kamera tamu acara yang sama.
const t = await buka(`${BASE}/produk/qr-digicam/tv/?e=contoh-gebyok-asri`, 1280, 720, `new Promise((r) => setTimeout(() => r({
  wall: document.querySelectorAll('#wall li').length, qr: !!document.querySelector('#qr-code svg'), qrHidden: document.querySelector('#qr').hidden }), 30000))`);
assert.equal(t.wall, 4, 'dinding berisi 4 polaroid');
assert.ok(t.qr && !t.qrHidden, 'QR tampil di TV');
console.log('uji-bagi: semua lolos', p, t);

// 3. Halaman "Kenangan saya": ingatan tamu di HP ini muncul tanpa mengetik nama; token jahat ditolak.
const k = await buka(`${BASE}/produk/tamu/?e=contoh-gebyok-asri`, 390, 844, `(async () => {
  DK_TAMU.catat('contoh-gebyok-asri', { nama: 'Rina', dc: 'abc123XYZ', foto: 3, suara: 'tok3n-aman-1234567890' });
  DK_TAMU.catat('contoh-gebyok-asri', { suara: '"><img src=x onerror=alert(1)>' });
  const f = document.createElement('iframe'); f.src = location.href; document.body.append(f);
  await new Promise((r) => (f.onload = r)); await new Promise((r) => setTimeout(r, 1500));
  const d = f.contentDocument;
  return { halo: d.querySelector('#halo').textContent, kamera: d.querySelector('#kamera-buka').getAttribute('href'),
    suara: [...d.querySelectorAll('#suara-list a')].map((a) => a.getAttribute('href')), ucapan: !d.querySelector('#k-ucapan').hidden };
})()`);
assert.equal(k.halo, 'Halo, Rina.');
assert.match(k.kamera, /qr-digicam\/\?e=contoh-gebyok-asri&k=abc123XYZ$/);
assert.deepEqual(k.suara, ['../telepon-pesan-suara/dengar/?e=contoh-gebyok-asri&t=tok3n-aman-1234567890'], 'hanya token sah');
assert.ok(k.ucapan);
console.log('uji-bagi: halaman Kenangan saya lolos', k);
