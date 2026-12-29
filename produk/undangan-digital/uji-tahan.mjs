// Uji tahan banting: sembilan cara aplikasi biasanya rusak di tangan tamu, dicoba pada satu contoh undangan.
//  1 sinyal buruk (kirim macet / offline)   2 teks diperbesar (setara zoom 200%)   3 isian hilang saat dimuat ulang
//  4 mode gelap paksa di HP                  5 terkirim dua kali (ketuk ganda)       6 tombol/geser kembali di galeri
//  7 nama sangat panjang                     8 HP diputar (mendatar)                9 kode jahat di nama tamu
// Pakai (server lokal di 127.0.0.1:8790 menyajikan folder produk/, sama seperti uji-hp.mjs):
//   node produk/undangan-digital/uji-tahan.mjs contoh-rumah-kenari [folder-keluaran]
// Keluar dengan kode 1 bila ada yang gagal. Potret tiap kasus disimpan di folder keluaran untuk dilihat sendiri.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [slug = 'contoh-gebyok-asri', out = join(tmpdir(), 'uji-tahan', slug)] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const BASE = 'http://127.0.0.1:8790/undangan-digital';
const exe = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const port = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn(exe, ['--headless=new', '--hide-scrollbars', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ut-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); const errs = [];
// Per-scenario request handling: config.js (demo or fake live), event JSON rewrite, RPC answers or a hang.
let mode = { live: false, ubah: null, gantung: false };
const json = (o) => Buffer.from(JSON.stringify(o)).toString('base64');
ws.onmessage = async (e) => {
  const m = JSON.parse(e.data);
  if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request, responseStatusCode } = m.params, url = request.url;
  const isi = (body, type = 'application/json') => send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: type }], body });
  if (/config\.js/.test(url)) return isi(Buffer.from(mode.live ? `window.UNDANGAN_CONFIG={SUPABASE_URL:'${BASE}/palsu',SUPABASE_ANON_KEY:'uji'};` : 'window.UNDANGAN_CONFIG={};').toString('base64'), 'text/javascript');
  if (/\/palsu\/rest\/v1\/rpc\/get_event/.test(url)) { const ev = await (await fetch(`${BASE}/events/${slug}.json`)).json(); return isi(json({ ...(mode.ubah ? mode.ubah(ev) : ev), guest_name: 'Tamu Uji' })); }
  if (/\/palsu\/rest\/v1\/rpc\/get_wishes/.test(url)) return isi(json([]));
  if (/\/palsu\/rest\/v1\/rpc\//.test(url)) { if (mode.gantung) return; return send('Fetch.fulfillRequest', { requestId, responseCode: 204, responseHeaders: [] }); }
  if (/\/events\/[\w-]+\.json/.test(url) && responseStatusCode && mode.ubah) {
    const b = await send('Fetch.getResponseBody', { requestId });
    const ev = JSON.parse(b.base64Encoded ? Buffer.from(b.body, 'base64').toString() : b.body);
    return isi(json(mode.ubah(ev)));
  }
  send('Fetch.continueRequest', { requestId });
};
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true })).result?.value;
const shot = async (name) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); writeFileSync(join(out, name + '.jpg'), Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }, { urlPattern: '*/palsu/*' }, { urlPattern: '*/events/*.json*', requestStage: 'Response' }] });
const layar = (width, height) => send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: true });
const buka = async (q = '&u=k7x2', bukaUndangan = true) => {
  await send('Page.navigate', { url: `${BASE}/u/?e=${slug}${q}` }); await sleep(3800);
  if (bukaUndangan) { await ev(`document.getElementById('open')?.click()`); await sleep(7500); await ev(`document.querySelectorAll('button').forEach(b=>{if(/Lanjut|Lewati|Tarik/.test(b.textContent))b.click()})`); await sleep(1500); }
};
// same decoration exclusions as uji-hp.mjs: clipped scenery may sit outside the screen on purpose
const LEBAR = `(()=>{const W=innerWidth;const sw=document.documentElement.scrollWidth;const l=[...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();if(!r.width||getComputedStyle(e).visibility==='hidden')return false;if(e.closest('[aria-hidden="true"],.ad-partikel,.lightbox,.sb-dek,.cover,.skip,.hp,.stage,.kn-latar')||!e.textContent.trim()&&!e.matches('input,select,textarea,button'))return false;return r.right>W+1||r.left<-1}).slice(0,5).map(e=>e.tagName+'.'+String(e.className).slice(0,30)+' '+Math.round(e.getBoundingClientRect().right));return {sw,W,l}})()`;
// text that overflows its own box without wrapping (cut off) inside the visible content
const POTONG = `[...document.querySelectorAll('main h1,main h2,main h3,main p,main b,main a,main button,main label,.cover p,.cover h1,.cover b')].filter(e=>e.offsetParent&&!e.closest('[aria-hidden="true"],.kn-latar')&&e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).overflow!=='visible').slice(0,5).map(e=>e.tagName+'.'+e.className+': '+e.textContent.trim().slice(0,30))`;
const KLIP = `[...document.querySelectorAll('.cover-inner *, #main h1, #main h2, #main h2 span, #main h3, #main p, #main button, #main .btn, #main label')].filter(e=>{if(!e.offsetParent||e.closest('.kn-latar,.lightbox,.nav-bawah,.sb-dek')||(e.closest('[aria-hidden="true"]')&&!e.matches('h1 *,h2 *'))||!e.textContent.trim())return false;const r=e.getBoundingClientRect();return r.width&&(r.right>innerWidth+2||r.left<-2)}).slice(0,5).map(e=>e.tagName+'.'+String(e.className).slice(0,24)+' '+Math.round(e.getBoundingClientRect().left)+'..'+Math.round(e.getBoundingClientRect().right))`;
const gagal = [];
const cek = (ok, pesan) => { if (!ok) gagal.push(pesan); console.log(`${ok ? 'ok   ' : 'GAGAL'} ${pesan}`); };
const gulirSemua = async () => { await ev(`(async()=>{for(let y=0;y<document.body.scrollHeight;y+=innerHeight*.8){scrollTo(0,y);await new Promise(r=>setTimeout(r,120))}scrollTo(0,0)})()`); await sleep(600); };

// 2 + 8: small phone, text at 200% (same as a 188px-wide screen), landscape
for (const [nama, w, h] of [['hp-kecil-320', 320, 640], ['teks-200persen', 188, 406], ['mendatar', 812, 375]]) {
  await layar(w, h); await buka('&u=k7x2', false);
  for (let i = 0; i < 60 && await ev(`document.getElementById('cover').hidden`); i++) await sleep(200); // the first page of a cold browser can be slow; this case is about reach, not speed
  await shot(`${nama}-sampul`);
  const s0 = await ev(LEBAR), k0 = await ev(KLIP);
  const tombol = await ev(`(()=>{const b=document.getElementById('open').getBoundingClientRect();return b.bottom<=innerHeight*3&&b.width>0})()`);
  await ev(`document.getElementById('open').click()`); await sleep(7500); await ev(`document.querySelectorAll('button').forEach(b=>{if(/Lanjut|Lewati|Tarik/.test(b.textContent))b.click()})`); await sleep(1500);
  await shot(`${nama}-isi`); await gulirSemua();
  const s1 = await ev(LEBAR), pot = await ev(POTONG), k1 = await ev(`(async()=>{const l=[];for(let y=0;y<document.body.scrollHeight;y+=innerHeight*.8){scrollTo(0,y);await new Promise(r=>setTimeout(r,150));document.getAnimations().forEach(a=>{try{if(a.effect.getTiming().iterations!==Infinity)a.finish()}catch{}});l.push(...${KLIP})}scrollTo(0,0);return [...new Set(l)].slice(0,5)})()`);
  cek(!k0.length && !k1.length, `${nama}: tidak ada isi yang terpotong di tepi layar ${JSON.stringify([...k0, ...k1])}`);
  cek(s0.sw <= w && s1.sw <= w && !s0.l.length && !s1.l.length, `${nama}: tidak ada yang melebar keluar layar ${JSON.stringify([s0.sw, s1.sw, ...s0.l, ...s1.l])}`);
  cek(tombol, `${nama}: tombol buka undangan terjangkau`);
  cek(!pot.length, `${nama}: tidak ada teks terpotong ${JSON.stringify(pot)}`);
}
await layar(375, 812);

// 7 + 9: very long names and a script in the guest name (via ?kepada= and via the guest list)
const JAHAT = `"><img src=x onerror="window.__xss=1"><script>window.__xss=1</script>`;
mode.ubah = (e) => ({ ...e, names: ['Andi Nurul Fadhilah Ramadhani Putri Kusumawardhani', 'Muhammad Rizal Abdurrahman Pratama Wijayakusuma'],
  demo_guests: { k7x2: `Keluarga Besar Bapak Haji Muhammad Abdurrahman ${JAHAT}` } });
await buka('&u=k7x2', false); await shot('nama-panjang-sampul');
const lp0 = await ev(LEBAR), kp0 = await ev(KLIP);
await ev(`document.getElementById('open').click()`); await sleep(2500); await shot('nama-panjang-pembuka'); await sleep(5000);
await ev(`document.querySelectorAll('button').forEach(b=>{if(/Lanjut|Lewati|Tarik/.test(b.textContent))b.click()})`); await sleep(1500);
await shot('nama-panjang-isi'); await gulirSemua();
const lp1 = await ev(LEBAR), kp1 = await ev(`(async()=>{const l=[];for(let y=0;y<document.body.scrollHeight;y+=innerHeight*.8){scrollTo(0,y);await new Promise(r=>setTimeout(r,150));document.getAnimations().forEach(a=>{try{if(a.effect.getTiming().iterations!==Infinity)a.finish()}catch{}});l.push(...${KLIP})}scrollTo(0,0);return [...new Set(l)].slice(0,5)})()`);
cek(!kp0.length && !kp1.length, `nama panjang: nama tidak terpotong di tepi layar ${JSON.stringify([...kp0, ...kp1])}`);
cek(!lp0.l.length && !lp1.l.length && lp1.sw <= 375, `nama panjang: tidak melebar ${JSON.stringify([...lp0.l, ...lp1.l])}`);
cek(!(await ev(`!!window.__xss || !!document.querySelector('img[src="x"]')`)), 'kode jahat di nama tamu (daftar tamu) tidak berjalan');
mode.ubah = null;
await buka(`&kepada=${encodeURIComponent(JAHAT)}`);
cek(!(await ev(`!!window.__xss || !!document.querySelector('img[src="x"]')`)), 'kode jahat di ?kepada= tidak berjalan');

// 4: the phone's forced dark mode does not invert the invitation
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
await send('Emulation.setAutoDarkModeOverride', { enabled: true });
await buka('&u=k7x2', false); await shot('mode-gelap-sampul');
const skema = await ev(`({meta:document.querySelector('meta[name=color-scheme]')?.content, css:document.documentElement.style.colorScheme})`);
cek(/only light|dark/.test(skema.meta || '') && skema.meta.split(' ').sort().join() === String(skema.css).split(' ').sort().join(), `mode gelap: color-scheme dikunci ke tema (${JSON.stringify(skema)})`);
await send('Emulation.setAutoDarkModeOverride', {}); await send('Emulation.setEmulatedMedia', { features: [] });

// 3 + 5 (demo mode): typed text survives a reload; a double tap sends one wish
await buka();
await ev(`(()=>{const n=document.getElementById('wish-name');if(n&&!n.closest('[hidden]')){n.value='Tamu Uji';n.dispatchEvent(new Event('input',{bubbles:true}))}const t=document.getElementById('wish-text');t.value='Selamat menempuh hidup baru, uji draf';t.dispatchEvent(new Event('input',{bubbles:true}))})()`);
await buka();
cek((await ev(`document.getElementById('wish-text').value`)) === 'Selamat menempuh hidup baru, uji draf', 'isian ucapan kembali setelah halaman dimuat ulang');
const sebelum = await ev(`JSON.parse(localStorage.getItem('wish:${slug}')||'[]').length`);
await ev(`(()=>{const b=document.getElementById('wish-btn');b.click();document.getElementById('wish-form').requestSubmit();b.click()})()`); await sleep(1500);
const sesudah = await ev(`JSON.parse(localStorage.getItem('wish:${slug}')||'[]').length`);
cek(sesudah - sebelum === 1, `ketuk ganda: ucapan terkirim satu kali (${sesudah - sebelum})`);
cek((await ev(`document.getElementById('wish-text').value`)) === '', 'draf ucapan dikosongkan setelah terkirim');

// 6: back gesture in the photo viewer closes the viewer, the guest stays on the invitation
if (await ev(`!!document.querySelector('.gal-open')`)) {
  const awal = await ev('location.href');
  await ev(`document.querySelector('.gal-open').scrollIntoView({behavior:'instant'})`); await sleep(500); const yAwal = await ev('Math.round(scrollY)');
  await ev(`document.querySelector('.gal-open').click()`); await sleep(500);
  await ev('history.back()'); await sleep(800);
  cek((await ev(`!document.getElementById('lightbox').open`)) && (await ev('location.href')) === awal && (await ev(`!document.getElementById('main').hidden`)),
    'tombol kembali menutup galeri, undangan tetap terbuka');
  await ev(`document.querySelector('.gal-open').click()`); await sleep(400); await ev(`document.getElementById('lb-close').click()`); await sleep(600);
  cek((await ev('location.href')) === awal && (await ev(`!document.getElementById('main').hidden`)), 'menutup galeri dengan tombol X tidak meninggalkan undangan');
  const yAkhir = await ev('Math.round(scrollY)'); cek(yAwal > 0 && Math.abs(yAkhir - yAwal) < 60, `sesudah melihat foto, tamu tetap di galeri (${yAwal} -> ${yAkhir})`);
}

// 1 + 5 (live mode with a fake server): a hung request ends with a clear message; offline answers at once; a double tap sends once
mode = { live: true, ubah: null, gantung: true };
await buka('&u=k7x2');
let kirim = 0;
const hitung = `window.__k=0;const f0=window.fetch;window.fetch=(u,o)=>{if(/submit_wish/.test(u))window.__k++;return f0(u,o)}`;
await ev(hitung);
await ev(`(()=>{const t=document.getElementById('wish-text');t.value='Uji sinyal lemah';document.getElementById('wish-btn').click();document.getElementById('wish-btn').click()})()`);
await sleep(17000);
kirim = await ev('window.__k');
const macet = await ev(`({err:!document.getElementById('wish-err').hidden, btn:!document.getElementById('wish-btn').disabled, isi:document.getElementById('wish-text').value})`);
cek(kirim === 1, `sinyal lemah: ketuk ganda tetap satu permintaan (${kirim})`);
cek(macet.err && macet.btn && macet.isi === 'Uji sinyal lemah', `sinyal lemah: setelah 15 detik muncul pesan, tombol bisa ditekan lagi, tulisan tidak hilang ${JSON.stringify(macet)}`);
await shot('sinyal-lemah');
await send('Network.enable'); await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
const t0 = Date.now();
await ev(`document.getElementById('rsvp-form').attend[0].click(); document.getElementById('rsvp-btn').click()`); await sleep(1200);
cek((await ev(`!document.getElementById('rsvp-err').hidden && !document.getElementById('rsvp-btn').disabled`)) && Date.now() - t0 < 5000, 'tanpa sinyal: konfirmasi langsung memberi pesan, tidak berputar terus');
await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
mode = { live: true, ubah: null, gantung: false };
await ev(`document.getElementById('gift-form') && !document.getElementById('gift-form').hidden`) && await (async () => {
  await ev(hitung.replace('submit_wish', 'submit_gift'));
  await ev(`document.getElementById('gift-btn').click()`); await sleep(1200); await ev(`document.getElementById('gift-btn').click()`); await sleep(1200);
  cek((await ev('window.__k')) === 1, `konfirmasi hadiah: ketuk lagi setelah terkirim tidak mengirim dua kali (${await ev('window.__k')})`);
})();
// the event page itself on a dead connection: a clear message with a retry button
mode = { live: true, ubah: null, gantung: false };
await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
await send('Page.navigate', { url: `${BASE}/u/?e=${slug}&u=k7x2` }).catch(() => {}); await sleep(3000);
await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

const galat = errs.filter((e) => !/favicon|adegan\/latar\.webp|net::ERR|Failed to fetch|AbortError|offline/.test(e));
cek(!galat.length, `tidak ada error JavaScript ${JSON.stringify(galat.slice(0, 3))}`);
console.log(gagal.length ? `GAGAL ${slug}: ${gagal.length} kasus` : `OK ${slug}: tahan banting, potret di ${out}`);
chrome.kill(); process.exit(gagal.length ? 1 : 0);
