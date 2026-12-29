// Uji antrean meja (kirim lagi, unduh catatan, tidak saling menimpa), mode CONTOH (tanpa database asli):
// `node produk/buku-tamu-digital/uji-antre.mjs [http://127.0.0.1:8790/] [folder-gambar]`
import { spawn } from 'node:child_process'; import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
const B = process.argv[2] || 'http://127.0.0.1:8790/', OUT = process.argv[3];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const port = 9850 + Math.floor(Math.random() * 90);
const chrome = spawn(process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'up-'))}`, 'about:blank'], { stdio: 'ignore' });
let t; for (let i = 0; i < 150 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const wait = new Map(); let errs = [];
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; wait.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m.result); wait.delete(m.id); } if (m.method === 'Runtime.exceptionThrown') errs.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]); };
const ev = async (x) => (await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true })).result?.value;
const ok = (c, m) => { console.log((c ? 'OK    ' : 'GAGAL ') + m); if (!c) process.exitCode = 1; };
const shot = async (n) => { if (!OUT) return; const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 78 }); writeFileSync(`${OUT}/${n}.jpg`, Buffer.from(r.data, 'base64')); };
await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
await send('Network.setBypassServiceWorker', { bypass: true }); await send('Network.setBlockedURLs', { urls: ['*supabase.co*'] });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
const buka = async (path) => { errs = []; await send('Page.navigate', { url: B + 'buku-tamu-digital/' + path }); for (let i = 0; i < 40; i++) { await sleep(250); if (await ev(`!!document.querySelector('#main:not([hidden]), #failed:not([hidden])')`)) break; } await sleep(500); };
const klik = (s) => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)}); e.click(); return 1})()`);

// ---------- antrean meja: "Coba kirim lagi", "Unduh catatan HP ini", dan catatan yang tidak saling menimpa ----------
const antre = `BT.meja.antre.list()`;
const siap = async () => { await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=D'); };
await siap();
ok(await ev(`document.querySelector('#antre').hidden && document.querySelector('#unduh-catatan').hidden`), 'belum ada catatan: dua tombol tidak tampil');
// dua catatan yang dulu ditolak: Bu Rina sekarang bisa masuk, kode ngawur tetap ditolak
await ev(`(async () => { for (const v of [{ id: 'g1', code: null, nama: '=Bu Rina', pax: 2, hadiah: [{ id: 'h1', jenis: 'amplop', catatan: 'putih, "besar"', nomor: 'D-1' }], t: 1, gagal: 'Akses HP ini dicabut.' }, { id: 'g2', code: 'ngawur', pax: 1, hadiah: [], t: 2, gagal: 'Belum tersimpan. Coba lagi.' }]) await BT.meja.antre.simpan(v); })()`);
await siap(); await sleep(400);
ok(/2 catatan ditolak/.test(await ev(`document.querySelector('#antre').innerText`)) && !(await ev(`document.querySelector('#kirim-lagi').hidden`)), 'ditolak: jumlah dan tombol Coba kirim lagi tampil');
await shot('antre-ditolak');
const DL = mkdtempSync(join(tmpdir(), 'up-dl-')); await send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: DL });
const unduh = async () => { for (const f of readdirSync(DL)) rmSync(join(DL, f), { force: true }); await klik('#unduh-antre'); for (let i = 0; i < 20; i++) { await sleep(200); const f = readdirSync(DL).find((x) => x.endsWith('.csv')); if (f) return [f, readFileSync(join(DL, f), 'utf8')]; } return ['', '']; };
let [nf, isi] = await unduh();
ok(/^catatan-meja-contoh-gebyok-asri-D-.*\.csv$/.test(nf) && isi.includes(`'=Bu Rina`) && isi.includes('"putih, ""besar"""') && isi.includes('D-1') && /ditolak/.test(isi) && /ngawur/.test(isi), `unduhan berisi catatan yang ditolak, aman di Excel (${nf})`);
await klik('#kirim-lagi'); await sleep(1500);
ok(await ev(`${antre}.then((l) => l.map((v) => v.id).join())`) === 'g2', 'Coba kirim lagi: yang bisa masuk terkirim, yang tetap ditolak tidak hilang');
ok(/1 catatan ditolak/.test(await ev(`document.querySelector('#antre').innerText`)) && /Kode tamu tidak ditemukan/.test(await ev(`document.querySelector('#antre').innerText`)), 'alasan penolakan tertulis');
await ev(`${antre}.then((l) => Promise.all(l.map((v) => BT.meja.antre.selesai(v))))`);
// sinyal putus: hadiah kedua untuk tamu yang sama tidak menimpa hadiah pertama
await siap(); await ev(`window.asli = BT.meja.kirim; BT.meja.kirim = async () => { throw new TypeError('putus'); }; 1`);
const simpan = async (jenis) => { await klik(`[data-jenis=${jenis}]`); await sleep(150); await klik('#simpan'); await sleep(500); };
await klik('#walkin'); await ev(`document.querySelector('#t-nama-in').value='Pak Budi'`); await simpan('amplop'); await sleep(3700);
await klik('#baru button'); await sleep(200); await klik('#pax-plus'); await simpan('kado');
ok(await ev(`${antre}.then((l) => l.flatMap((v) => v.hadiah.map((h) => h.jenis)).join())`) === 'amplop,kado', 'sinyal putus: hadiah pertama dan kedua sama-sama tersimpan');
await sleep(3700);
[nf, isi] = await unduh(); ok(/Pak Budi/.test(isi) && /Amplop/.test(isi) && /Kado/.test(isi) && /menunggu/.test(isi), 'unduhan berisi catatan yang menunggu sinyal');
await shot('antre-menunggu');
// catatan baru yang ditolak tidak ikut membuang catatan lama
await ev(`BT.meja.kirim = async () => { throw new Error('Nomor hadiah sudah dipakai'); }; 1`);
await klik('#baru button'); await sleep(200); await simpan('lainnya');
ok(await ev(`${antre}.then((l) => l.length)`) === 2, 'catatan baru ditolak: dua catatan lama tetap ada');
await klik('#batal'); await ev(`BT.meja.kirim = asli; 1`); await klik('#kirim-lagi'); await sleep(1800);
ok(/Semua catatan sudah terkirim/.test(await ev(`document.querySelector('#antre').innerText`)) && await ev(`${antre}.then((l) => l.length)`) === 0, 'semua terkirim: tertulis jelas');
await shot('antre-terkirim');
await buka('rekap/?e=contoh-gebyok-asri&demo=1&k=demo'); const rb = await ev(`document.querySelector('#list').innerText`);
ok(/Bu Rina/.test(rb) && /Pak Budi/.test(rb) && /D-1/.test(rb) && /Kado/i.test(rb), 'rekap menerima semua catatan');
ok(await ev(`(async () => { const r = await BT.meja.rekap(); return r.tamu.find((t) => t.nama === 'Pak Budi'); })().then((t) => t.pax + '/' + t.hadiah.length)`) === '2/2', 'jumlah orang terbaru yang dipakai, dua hadiah masuk');
await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=D'); await klik('#unduh-catatan'); await sleep(800);
const csv = readdirSync(DL).filter((x) => x.endsWith('.csv')).sort();
ok(csv.length > 0 && /terkirim/.test(readFileSync(join(DL, csv.at(-1)), 'utf8')), 'tanpa antrean pun catatan HP bisa diunduh');

ok(errs.length === 0, `tanpa error JS ${errs.join(' | ')}`);
ws.close(); chrome.kill();
