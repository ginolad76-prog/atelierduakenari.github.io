// Uji sambungan ekosistem Buku Tamu (server lokal menyajikan produk/, lalu `node produk/buku-tamu-digital/uji-ekosistem.mjs [http://127.0.0.1:8790/] [folder-gambar]`).
// 1) kode tamu ?u= diteruskan ke get_event & submit_wish (Supabase TIRUAN, bukan database asli), 2) QR kamera acara (?dc=),
// 3) kartu Serah Terima di moderasi, 4) pemindai jsQR saat BarcodeDetector tidak ada (iPad).
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const B = process.argv[2] || 'http://127.0.0.1:8790/', OUT = process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const port = 9750 + Math.floor(Math.random() * 90);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ue-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 150 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); let errs = []; const panggilan = []; let tiruan = false;
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const b64 = (s) => Buffer.from(s).toString('base64');
ws.onmessage = (e) => {
  const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]);
  if (m.method !== 'Fetch.requestPaused') return;
  const { requestId, request: r } = m.params;
  if (/config\.js/.test(r.url)) return send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'text/javascript' }],
    body: b64(tiruan ? "window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin+'/tiruan',SUPABASE_ANON_KEY:'anon',SKEMA:{}};" : 'window.UNDANGAN_CONFIG={};') });
  // fake Supabase: records what the page sends, answers like the real RPCs
  const fn = (r.url.match(/rpc\/([a-z_]+)/) || [])[1], body = r.postData ? JSON.parse(r.postData) : {};
  panggilan.push({ fn, body });
  const jawab = fn === 'get_event' ? { slug: 'contoh-gebyok-asri', names: ['Sekar', 'Wisnu'], style: 'gebyok-asri', guest_name: body.p_code === 'abc123' ? 'Ibu Sari & Keluarga' : undefined,
    paket: { 'buku-tamu-digital': { pilihan: 'tv' } }, guestbook: {} } : fn === 'submit_wish' ? 'w1' : null;
  send('Fetch.fulfillRequest', { requestId, responseCode: 200, responseHeaders: [{ name: 'Content-Type', value: 'application/json' }, { name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }], body: b64(JSON.stringify(jawab)) });
};
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const ok = (c, m) => { console.log((c ? 'OK    ' : 'GAGAL ') + m); if (!c) process.exitCode = 1; };
const shot = async (n) => { if (!OUT) return; const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 75 }); writeFileSync(`${OUT}/${n}.jpg`, Buffer.from(r.data, 'base64')); };
const buka = async (path, w = 390, h = 844) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: w < 800 }); errs = []; await send('Page.navigate', { url: B + 'buku-tamu-digital/' + path });
  // wait until the page has finished loading its event (first load of a fresh browser can be slow)
  for (let i = 0; i < 40; i++) { await sleep(250); if (await ev(`!!document.querySelector('#main:not([hidden]), #app:not([hidden]), #failed:not([hidden]), #start-msg:not(:empty)')`)) break; }
  await sleep(600); };
await send('Runtime.enable'); await send('Page.enable');
await send('Fetch.enable', { patterns: [{ urlPattern: '*config.js*' }, { urlPattern: '*/tiruan/*' }] });
await send('Network.enable'); await send('Network.setBypassServiceWorker', { bypass: true }); // SW fetches would skip the fake config
await send('Network.setBlockedURLs', { urls: ['*vbeueqssgurlxbtbdxtg*', '*trqjrhgtvvfviwcdhccp*'] }); // never the real database

// 1. kode tamu dari undangan
tiruan = true;
await buka('tulis/?e=contoh-gebyok-asri&u=%3Cscript%3E');
ok(panggilan.some((p) => p.fn === 'get_event' && p.body.p_code === 'script'), 'tulis ?u=: karakter aneh dibuang sebelum dikirim');
panggilan.length = 0;
await buka('tulis/?e=contoh-gebyok-asri&u=ABC123');
ok(panggilan.some((p) => p.fn === 'get_event' && p.body.p_code === 'abc123'), 'tulis ?u=: kode tamu dikirim ke get_event (huruf kecil)');
ok(await ev(`document.querySelector('#name').value`) === 'Ibu Sari & Keluarga', 'tulis ?u=: nama tamu terisi sendiri');
await ev(`(()=>{document.querySelector('textarea').value='Selamat ya, semoga bahagia selalu.';document.querySelector('#form').requestSubmit();return 1})()`); await sleep(1500);
ok(panggilan.some((p) => p.fn === 'submit_wish' && p.body.p_code === 'abc123' && p.body.p_name === 'Ibu Sari & Keluarga'), 'tulis ?u=: ucapan terkirim dengan kode tamu');
// ingatan HP (DK_TAMU) dari pintu lain: kode undangan dipakai walau link ucapan tanpa ?u=
await ev(`localStorage.setItem('dk-tamu:contoh-gebyok-asri', JSON.stringify({ nama: 'Dewi Kamera', u: 'abc123', dc: 'qrmeja77' }))`);
panggilan.length = 0;
await buka('tulis/?e=contoh-gebyok-asri');
ok(panggilan.some((p) => p.fn === 'get_event' && p.body.p_code === 'abc123'), 'tulis: kode undangan dari ingatan HP (DK_TAMU)');
await ev(`localStorage.removeItem('dk-tamu:contoh-gebyok-asri')`);
tiruan = false;

// 2. QR kamera acara (contoh: kamera mode contoh)
await buka('tv/?e=contoh-gebyok-asri&demo=1&auto=1&sim=0&dc=qrmeja99', 1280, 720);
ok(await ev(`!document.querySelector('#qr-kamera').hidden && !!document.querySelector('#qr-kamera svg') && document.querySelector('#qr').hidden`), 'TV (Peta QR): satu QR saja, kamera acara');
await shot('eko-tv');
await buka('tv/?e=contoh-gebyok-asri&demo=1&auto=1&sim=0', 1280, 720);
ok(await ev(`!document.querySelector('#qr').hidden && document.querySelector('#qr-kamera').hidden`), 'TV tanpa kamera acara: QR ucapan tetap ada');
await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&dc=qrmeja99', 820, 1180);
ok(await ev(`!document.querySelector('#kamera-btn') && !document.querySelector('#kamera-dlg')`), 'meja (Peta QR): tanpa QR kamera, antrean tidak tertahan');
await buka('checkin/?e=contoh-gebyok-asri&demo=1&d=demo&dc=qrmeja99', 820, 1180);
ok(await ev(`!document.querySelector('#kamera')`), 'check-in (Peta QR): tanpa QR kamera');
// pemindai QR USB/Bluetooth: mengetik sangat cepat lalu Enter, kolom pencarian sedang terfokus
await ev(`(()=>{const q=document.querySelector('#q');q.focus();q.value='';window.__kode=null;return 1})()`);
const ketik = async (teks, jeda) => { for (const ch of teks) { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); if (jeda) await sleep(jeda); }
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 }); };
await ketik('https://x.test/u/?e=contoh-gebyok-asri&u=zz9tidakada', 0); await sleep(1500);
const setelah = await ev(`[document.querySelector('#q').value, document.querySelector('#err').hidden ? '' : document.querySelector('#err').textContent, document.querySelector('#welcome').hidden].join('|')`);
ok(/^\|.+\|true$/.test(setelah || ''), `check-in: pemindai USB terbaca tanpa mengetuk kolom (${setelah})`);
await buka('checkin/?e=contoh-gebyok-asri&demo=1&d=demo', 820, 1180);
await ev(`document.querySelector('#q').focus()`); await ketik('rahman', 120); await sleep(800);
ok(await ev(`document.querySelector('#q').value`) === 'rahman', 'check-in: ketikan kru biasa tidak dianggap pemindai');
await buka('tulis/?e=contoh-gebyok-asri&demo=1&dc=qrmeja99');
await ev(`(()=>{document.querySelector('#name').value='Budi';document.querySelector('textarea').value='Selamat menempuh hidup baru.';document.querySelector('#form').requestSubmit();return 1})()`); await sleep(1500);
ok(await ev(`!document.querySelector('#ke-kamera').hidden && document.querySelector('#ke-kamera').href.includes('qr-digicam/index.html?e=contoh-gebyok-asri&k=qrmeja99')`), 'tulis: tautan Foto pakai kamera acara');
await buka('tulis/?e=contoh-gebyok-asri&demo=1&dc=qrmeja99&kiosk=1');
await ev(`(()=>{document.querySelector('#name').value='Budi';document.querySelector('textarea').value='Selamat menempuh hidup baru.';document.querySelector('#form').requestSubmit();return 1})()`); await sleep(1500);
ok(await ev(`document.querySelector('#ke-kamera').hidden`), 'tulis kiosk: tanpa tautan kamera');

// Kenangan saya: nama dari ingatan HP, ucapan dicatat, tautan ke halaman tamu; tablet kiosk tidak membaca/menulis ingatan
await buka('tulis/?e=contoh-gebyok-asri&demo=1');
await ev(`localStorage.setItem('dk-tamu:contoh-gebyok-asri', JSON.stringify({ nama: 'Dewi Kamera', dc: 'qrmeja77' }))`);
await buka('tulis/?e=contoh-gebyok-asri&demo=1');
ok(await ev(`document.querySelector('#name').value`) === 'Dewi Kamera', 'tulis: nama terisi dari ingatan HP');
await ev(`(()=>{document.querySelector('textarea').value='Bahagia selalu ya.';document.querySelector('#form').requestSubmit();return 1})()`); await sleep(1500);
const ingat = JSON.parse(await ev(`localStorage.getItem('dk-tamu:contoh-gebyok-asri')`));
ok(ingat.ucapan > 0 && ingat.nama === 'Dewi Kamera', 'tulis: ucapan dicatat di ingatan HP');
ok(await ev(`!document.querySelector('#kenangan').hidden && document.querySelector('#kenangan').href.endsWith('/tamu/?e=contoh-gebyok-asri') &&!document.querySelector('#kenangan').href.includes('buku-tamu-digital')`), 'tulis: tautan Kenangan saya');
ok(await ev(`document.querySelector('#ke-kamera').href.includes('k=qrmeja77')`), 'tulis: kamera acara dari ingatan HP');
await shot('eko-tulis-selesai');
await buka('tulis/?e=contoh-gebyok-asri&demo=1&kiosk=1');
ok(await ev(`document.querySelector('#name').value`) === '', 'tulis kiosk: tidak membaca nama tamu sebelumnya');

// 3. Serah Terima di halaman pengantin
await buka('moderasi/?e=contoh-gebyok-asri&demo=1&k=demo');
ok(await ev(`!document.querySelector('#serah-card').hidden && document.querySelector('#serah-link').href.includes('serah-terima/index.html?d=contoh-gebyok-asri')`), 'moderasi: kartu Serah Terima tampil');
await shot('eko-moderasi');

// 4. iPad: tanpa BarcodeDetector, jsQR membaca QR undangan
await buka('checkin/?e=contoh-gebyok-asri&demo=1&d=demo', 820, 1180);
const hasil = await ev(`(async () => {
  delete window.BarcodeDetector; window.BarcodeDetector = undefined; delete window.BarcodeDetector;
  if (!window.qrcode) await new Promise((ok) => document.head.appendChild(Object.assign(document.createElement('script'), { src: 'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js', onload: ok }))); // test-only: draw a QR to read
  const img = new Image(); img.src = 'data:image/svg+xml;base64,' + btoa(BT.qr('https://atelierduakenari.github.io/produk/undangan-digital/u/?e=contoh-gebyok-asri&u=k7x2')); await img.decode();
  const c = Object.assign(document.createElement('canvas'), { width: 400, height: 400 }), g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 400); g.drawImage(img, 20, 20, 360, 360);
  Object.defineProperty(c, 'videoWidth', { value: 400 }); Object.defineProperty(c, 'videoHeight', { value: 400 });
  const baca = await BT_PINDAI.detektor(); return [typeof window.jsQR, await baca(c)];
})()`);
ok(hasil?.[0] === 'function' && /u=k7x2/.test(hasil?.[1] || ''), `iPad: jsQR membaca QR undangan (${hasil?.[1]})`);
ok(errs.length === 0, `tanpa error JS ${errs.join(' | ')}`);
ws.close(); chrome.kill();
