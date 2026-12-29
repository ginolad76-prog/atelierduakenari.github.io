// Uji foto besar + pegas.js di Buku Tamu (server lokal menyajikan produk/, lalu `node produk/buku-tamu-digital/uji-foto.mjs [http://127.0.0.1:8790/]`).
// Thumbnail uji ditaruh di luar #list: moderasi menggambar ulang daftarnya tiap 5 detik.
// Supabase/R2 diblokir: tidak ada panggilan ke database asli.
import { spawn } from 'node:child_process'; import { mkdtempSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const B = process.argv[2] || 'http://127.0.0.1:8790/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9600 + Math.floor(Math.random() * 90);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'uf-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 150 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); let errs = [];
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const ok = (c, m) => { console.log((c ? 'OK    ' : 'GAGAL ') + m); if (!c) process.exitCode = 1; };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBlockedURLs', { urls: ['*supabase.co*', '*r2.dev*', '*r2.cloudflarestorage.com*'] });
await send('Emulation.setDeviceMetricsOverride', { width: 375, height: 740, deviceScaleFactor: 1, mobile: true });

const SRC = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='400'%3E%3Crect width='300' height='400' fill='%235E1C26'/%3E%3C/svg%3E";
const THUMB = `<li><button type="button" class="bt-foto-kecil" data-foto="${SRC}"><img src="${SRC}" alt="Foto kado dari Tes" style="width:64px;height:64px"></button></li>`;
const pasangThumb = `(()=>{const u=document.createElement('ul');u.innerHTML=${JSON.stringify(THUMB)};document.querySelector('main, body').prepend(u);return 1})()`;
const ketuk = async () => { const [x, y] = await ev(`(()=>{const b=document.querySelector('[data-foto]');b.scrollIntoView({block:'center'});const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]})()`);
  for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
const D = `document.querySelector('dialog.bt-foto')`;

for (const hal of ['rekap', 'moderasi']) {
  errs = [];
  await send('Page.navigate', { url: `${B}buku-tamu-digital/${hal}/?e=contoh-gebyok-asri&demo=1&k=demo` }); await sleep(1800);
  ok(await ev(`!!window.DK_PEGAS`), `${hal}: pegas.js termuat`);
  await ev(pasangThumb); await ketuk(); await sleep(60);
  const awal = await ev(`${D}.open && ${D}.querySelector('img').style.transform`);
  ok(/scale\(0\.[0-9]/.test(awal || ''), `${hal}: foto tumbuh dari thumbnail (${(awal || '').slice(0, 40)})`);
  for (let i = 0; i < 80 && await ev(`${D}.querySelector('img').style.transform`); i++) await sleep(100); // until the spring settles, max 8 s: slow machines draw few frames
  const penuh = await ev(`[${D}.open, ${D}.querySelector('img').style.transform, ${D}.getAttribute('aria-label')].join('/')`); ok(penuh === 'true//Foto kado dari Tes', `${hal}: terbuka penuh, berlabel (${penuh})`);
  ok(await ev(`document.activeElement === ${D}.querySelector('button')`), `${hal}: fokus di tombol Tutup`);
  await ev(`${D}.querySelector('button').click()`); await sleep(60);
  const masih = await ev(`${D}.open`); await sleep(900);
  ok(masih === true && await ev(`${D}.open`) === false, `${hal}: Tutup bergerak dulu, lalu tertutup`);
  await ketuk(); await sleep(900);
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await sleep(1000); ok(await ev(`${D}.open`) === false, `${hal}: Esc menutup`);
  ok(errs.length === 0, `${hal}: tanpa error JS ${errs.join(' | ')}`);
}

// reduced motion: fade, no transform on the photo
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await send('Page.navigate', { url: `${B}buku-tamu-digital/rekap/?e=contoh-gebyok-asri&demo=1&k=demo` }); await sleep(1800);
await ev(pasangThumb); await ketuk(); await sleep(400);
ok(await ev(`${D}.open && ${D}.querySelector('img').style.transform === '' && getComputedStyle(${D}).opacity`) === '1', 'reduced-motion: hanya memudar, tanpa gerak');

// TV: no dialog, pegas not loaded, no errors
errs = []; await send('Emulation.setEmulatedMedia', { features: [] });
await send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: `${B}buku-tamu-digital/tv/?e=contoh-gebyok-asri&demo=1&auto=1` }); await sleep(2500);
ok(await ev(`!document.querySelector('dialog') && !window.DK_PEGAS`) && errs.length === 0, `mode TV: tidak tersentuh, tanpa error ${errs.join(' | ')}`);

ws.close(); chrome.kill();
