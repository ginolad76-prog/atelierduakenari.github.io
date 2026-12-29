// Uji penerima tamu banyak pos (tahap 1) di HP usher, mode CONTOH (tanpa database asli):
// `node produk/buku-tamu-digital/uji-pos.mjs [http://127.0.0.1:8790/] [folder-gambar]`
import { spawn } from 'node:child_process'; import { mkdtempSync, writeFileSync } from 'node:fs'; import { tmpdir } from 'node:os'; import { join } from 'node:path';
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

// mode Santai, Pos A: tamu tanpa undangan + pihak + hadiah bernomor A-1, A-2
await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=A');
ok(await ev(`document.querySelector('.mj-top .kicker').textContent`) === 'Pos A · Meja penerima tamu', 'judul menampilkan Pos A');
await klik('#walkin'); await sleep(300);
ok(await ev(`document.querySelector('#t-private').hidden`), 'Santai: tanpa peringatan daftar');
await ev(`document.querySelector('#t-nama-in').value='Pak Andi Wijaya'`); await klik('[data-pihak=pria]');
await klik('[data-jenis=amplop]'); await klik('[data-jenis=kado]'); await sleep(200);
const nomor = await ev(`[...document.querySelectorAll('.mj-h-nomor')].map((i) => i.value).join(',')`);
ok(nomor === 'A-1,A-2', `nomor stempel otomatis (${nomor})`);
await shot('pos-kartu');
await klik('#simpan'); await sleep(900);
ok(await ev(`[...document.querySelectorAll('#ok-nomor .mj-stempel')].map((e) => e.textContent).join(',')`) === 'A-1,A-2' && /Tempel stempel/.test(await ev(`document.querySelector('#s-ok').textContent`)), 'layar selesai menampilkan nomor stempel besar');
await shot('pos-selesai');
await sleep(3000);
// nomor kembar ditolak
await klik('#walkin'); await sleep(300);
await ev(`document.querySelector('#t-nama-in').value='Bu Sinta'`); await klik('[data-jenis=amplop]'); await sleep(200);
ok(await ev(`document.querySelector('.mj-h-nomor').value`) === 'A-3', 'nomor berikutnya diingat (A-3)');
await ev(`document.querySelector('.mj-h-nomor').value='A-1'`); await klik('#simpan'); await sleep(900);
ok(/sudah dipakai/.test(await ev(`document.querySelector('#t-err').textContent`)), 'nomor kembar ditolak');
await ev(`document.querySelector('.mj-h-nomor').value='B-9'`); await klik('#simpan'); await sleep(500);
ok(/berawalan A-/.test(await ev(`document.querySelector('#t-err').textContent`)), 'awalan pos lain ditolak');

// mode Private: tanpa undangan harus diizinkan tuan rumah
await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=B2&mode=private');
ok(await ev(`document.querySelector('#walkin').textContent`) === 'Tamu tidak ada di daftar', 'Private: tombol "Tamu tidak ada di daftar"');
await klik('#walkin'); await sleep(300);
ok(!(await ev(`document.querySelector('#t-private').hidden`)), 'Private: peringatan panggil tuan rumah');
await ev(`document.querySelector('#t-nama-in').value='Sepupu Jauh'`); await klik('#simpan'); await sleep(400);
ok(/Panggil tuan rumah/.test(await ev(`document.querySelector('#t-err').textContent`)), 'Private: tanpa izin tidak tercatat');
await shot('pos-private');
await ev(`document.querySelector('#t-izin').checked=true`); await klik('[data-jenis=amplop]'); await sleep(200);
ok(await ev(`document.querySelector('.mj-h-nomor').value`) === 'B2-1', 'dua HP satu pos: nomor B2-1');
await klik('#simpan'); await sleep(900);
ok(/tercatat/.test(await ev(`document.querySelector('#ok-h').textContent`)), 'Private: dengan izin tuan rumah tercatat');

// rekap pengantin: pos, pihak, nomor
await buka('rekap/?e=contoh-gebyok-asri&demo=1&k=demo');
const rk = await ev(`document.querySelector('#list').innerText`);
ok(/Pihak pria/.test(rk) && /Pos A/.test(rk) && /A-1/.test(rk) && /Diizinkan tuan rumah/.test(rk), 'rekap: pihak, pos, nomor stempel, izin');
await shot('pos-rekap');
// moderasi: pilihan mode tamu
await buka('moderasi/?e=contoh-gebyok-asri&demo=1&k=demo');
ok(await ev(`!document.querySelector('#mode-tamu-wrap').hidden && document.querySelector('#mode-tamu').value === 'santai'`), 'moderasi: pilihan Santai/Private');
ok(await ev(`!document.querySelector('#hapus-hari') ? false : document.querySelector('#hapus-hari').value === '90'`), 'moderasi: batas simpan data (bawaan 90 hari)');

// gerbang HP usher (QR pos): belum terdaftar -> daftar -> menunggu -> disetujui pemilik -> bisa mencatat
await buka('meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=C&hp=belum');
ok(!(await ev(`document.querySelector('#s-hp').hidden`)) && await ev(`document.querySelector('#s-cari').hidden`), 'HP baru: layar daftar, tidak bisa mencari');
await klik('#hp-kirim'); await sleep(300);
ok(/Tulis nama/.test(await ev(`document.querySelector('#hp-err').textContent`)), 'daftar tanpa nama ditolak');
await ev(`document.querySelector('#hp-nama').value='Rani'`); await ev(`document.querySelector('#hp-form').requestSubmit()`); await sleep(900);
ok(!(await ev(`document.querySelector('#hp-tunggu').hidden`)), 'sesudah daftar: menunggu persetujuan');
await shot('pos-hp-tunggu');
for (let i = 0; i < 40; i++) { await sleep(300); if (await ev(`!!document.querySelector('#main:not([hidden]) #s-cari:not([hidden])')`)) break; }
ok(await ev(`!document.querySelector('#s-cari').hidden`), 'disetujui: halaman terbuka sendiri, siap mencatat');
for (const [hp, teks] of [['dicabut', 'sudah dicabut'], ['luar', 'tidak berlaku']]) {
  await send('Network.clearBrowserCookies'); await buka(`meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=C&hp=${hp}`);
  await ev(`localStorage.removeItem('meja-hp-demo:contoh-gebyok-asri')`); await buka(`meja/?e=contoh-gebyok-asri&demo=1&d=demo&pos=C&hp=${hp}`);
  ok((await ev(`document.querySelector('#hp-h').textContent`)).includes(teks) && await ev(`document.querySelector('#s-cari').hidden`), `HP ${hp}: tertahan (${teks})`);
}
await shot('pos-hp-dicabut');
// halaman HP kru pemilik tanpa login: tidak membuka apa pun
await send('Page.navigate', { url: B + 'buku-tamu-digital/hp/?e=contoh-gebyok-asri' }); await sleep(1500);
ok(/Masuk ke dasbor dulu/.test(await ev(`document.querySelector('#failed').textContent`)), 'halaman HP kru: wajib login pemilik');
ok(errs.length === 0, `tanpa error JS ${errs.join(' | ')}`);
ws.close(); chrome.kill();
