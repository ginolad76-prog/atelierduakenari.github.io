// Percobaan penuh: pemilik membuat acara di dasbor, mengisi, mengunggah foto (termasuk foto cerita), lalu tamu membukanya.
// Database, login, dan penyimpanan foto TIRUAN di memori: tidak ada yang menyentuh Supabase asli.
// Pakai: node produk/undangan-digital/uji-dasbor.mjs <folder berisi minimal 4 foto .jpg> [gaya] [folder potret]
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, writeFileSync, mkdtempSync, mkdirSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, extname, resolve, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
const [folder, gaya = 'gebyok-asri', out = join(tmpdir(), 'uji-dasbor')] = process.argv.slice(2);
if (!folder) { console.error('Sebutkan folder foto.'); process.exit(1); }
mkdirSync(out, { recursive: true });
const foto = readdirSync(folder).filter((f) => /\.jpe?g$/i.test(f)).slice(0, 6).map((f) => resolve(folder, f));
const akar = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.webmanifest': 'application/json' };
const db = { acara: [], berkas: new Map(), rsvp: [], ucapan: [] };
const server = createServer(async (q, r) => {
  const u = new URL(q.url, 'http://x'), p = decodeURIComponent(u.pathname); const potong = []; for await (const c of q) potong.push(c); const isi = Buffer.concat(potong);
  const j = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (p.endsWith('/undangan-digital/config.js')) { r.writeHead(200, { 'content-type': 'text/javascript' }); return r.end(`window.UNDANGAN_CONFIG={SUPABASE_URL:location.origin,SUPABASE_ANON_KEY:'tiruan',SKEMA:{}};`); }
  if (p === '/rest/v1/events') {
    if (q.method === 'POST') { const a = { id: String(db.acara.length + 1), created_at: new Date().toISOString(), ...JSON.parse(isi) }; db.acara.push(a); return j([a], 201); }
    if (q.method === 'PATCH') { const a = db.acara.find((x) => `eq.${x.id}` === u.searchParams.get('id')); Object.assign(a, JSON.parse(isi)); return j([a]); }
    return j(db.acara);
  }
  if (p.startsWith('/rest/v1/rpc/')) {
    const fn = p.split('/').pop(), a = isi.length ? JSON.parse(isi) : {};
    if (fn === 'peran_saya') return j('pemilik');
    if (fn === 'catin_pin_buat') return j({ pin: '0412', token: 'f'.repeat(36) });
    if (fn === 'get_event') { const e = db.acara.find((x) => x.slug === a.p_slug); return j(e ? { slug: e.slug, style: e.style, ...JSON.parse(JSON.stringify(e.config).replaceAll(ASAL, 'https://foto.tiruan')), guest_group: a.p_code === 'tamu1' ? 'keluarga' : null, guest_name: a.p_code === 'tamu1' ? 'Bapak Tamu Uji' : null, guest_max: 2 } : null); }
    if (/^submit_rsvp/.test(fn)) { db.rsvp.push(a); return j({ ok: true }); }
    if (fn === 'submit_wish') { db.ucapan.push(a); return j({ ok: true }); }
    if (fn === 'get_wishes') return j(db.ucapan.map((w, i) => ({ id: i + 1, name: w.p_name || 'Bapak Tamu Uji', text: w.p_text, created_at: new Date().toISOString() })));
    return j(null);
  }
  if (p === '/rest/v1/pesanan' && u.searchParams.get('select') === 'klien_wa') return j([{ klien_wa: '0812-3456-7890' }]);
  if (p === '/rest/v1/guests' && q.method === 'GET') return j([{ id: 'g1', grp: 'keluarga', name: 'Bapak Tamu Uji', code: 'tamu1' }, { id: 'g2', grp: 'teman', name: 'Dimas', code: 'tamu2' }]);
  if (p.startsWith('/rest/v1/')) { r.writeHead(200, { 'content-type': 'application/json', 'content-range': '*/0' }); return r.end(q.method === 'HEAD' ? '' : '[]'); }
  if (p.startsWith('/functions/v1/')) return j({ error: 'BELUM_SIAP' }, 404); // sama seperti R2 belum siap: dasbor memakai Storage
  if (p.startsWith('/storage/v1/object/public/')) { const b = db.berkas.get(p.replace('/public/', '/')); if (!b) return j({}, 404); r.writeHead(200, { 'content-type': 'image/jpeg' }); return r.end(b); }
  if (p.startsWith('/storage/v1/object/')) { db.berkas.set(p, isi); return j({ Key: p }); }
  const f = normalize(join(akar, p.endsWith('/') ? `${p}index.html` : p)); if (!f.startsWith(akar) || !existsSync(f)) return j({}, 404);
  r.writeHead(200, { 'content-type': MIME[extname(f)] || 'application/octet-stream' }); r.end(readFileSync(f));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const ASAL = `http://127.0.0.1:${server.address().port}`, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe', ['--headless=new', '--hide-scrollbars', '--mute-audio', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'ud-'))}`, 'about:blank'], { stdio: 'ignore' });
const gagal = []; const cek = (ok, apa, info = '') => { console.log(`${ok ? 'ok   ' : 'GAGAL'} ${apa}${ok ? '' : ` ${info}`}`); if (!ok) gagal.push(apa); };
const selesai = () => { chrome.kill(); server.close(); console.log(gagal.length ? `GAGAL ${gagal.length} butir` : `OK dasbor -> tamu (${gaya}), potret di ${out}`); process.exit(gagal.length ? 1 : 0); };
const batas = setTimeout(() => { cek(false, 'selesai dalam 90 detik'); selesai(); }, 90000);
let t; for (let i = 0; i < 50 && !t; i++) { await sleep(200); t = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((l) => l.find((x) => x.type === 'page')).catch(() => null); }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((ok) => { ws.onopen = ok; });
let seq = 0; const tunggu = new Map(), galat = [];
ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && tunggu.has(m.id)) { tunggu.get(m.id)(m.result ?? { error: m.error }); tunggu.delete(m.id); } if (m.method === 'Fetch.requestPaused') { const b = db.berkas.get(new URL(m.params.request.url).pathname.replace('/public/', '/')); send('Fetch.fulfillRequest', { requestId: m.params.requestId, responseCode: b ? 200 : 404, responseHeaders: [{ name: 'Content-Type', value: 'image/jpeg' }], body: (b || Buffer.alloc(0)).toString('base64') }); }
  if (m.method === 'Runtime.exceptionThrown') galat.push(m.params.exceptionDetails.exception?.description?.split('\n')[0] || m.params.exceptionDetails.text); };
const send = (method, params = {}) => new Promise((ok) => { const id = ++seq; tunggu.set(id, ok); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (x) => { const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result?.value; };
const sampai = async (x, ms = 12000) => { for (const a = Date.now(); Date.now() - a < ms; await sleep(150)) if (await ev(x).catch(() => false)) return true; return false; };
const shot = async (n) => { const r = await send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); writeFileSync(join(out, `${n}.jpg`), Buffer.from(r.data, 'base64')); };
const buka = async (url) => { await send('Page.navigate', { url: 'about:blank' }); await send('Page.navigate', { url }); };
try {
  await send('Page.enable'); await send('Runtime.enable'); await send('DOM.enable');
  await send('Fetch.enable', { patterns: [{ urlPattern: 'https://foto.tiruan/*' }] }); // undangan hanya menerima foto https
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `if(location.pathname.includes('/pemilik/'))localStorage.setItem('dk-owner-sesi',JSON.stringify({access_token:'e30.eyJhYWwiOiJhYWwyIn0.x',refresh_token:'tiruan',exp:Date.now()+36e5}));` });
  // 1. pemilik membuat acara
  await buka(`${ASAL}/pemilik/#baru`);
  cek(await sampai(`!!document.querySelector('#gaya option[value="${gaya}"]') && !document.querySelector('#v-detail').hidden`), 'tema ada di pilihan gaya dasbor');
  const isian = `const set=(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))};`;
  await ev(`{${isian}const f=document.querySelector('#form-acara').elements;set(f.nama1,'Ratri');set(f.nama2,'Galih');set(f.tanggal,'2027-08-14T09:00');set(f.gaya,'${gaya}');document.querySelector('#form-acara .tombol.utama').click()}`);
  cek(await sampai(`location.hash.includes('#acara/ratri-galih')`), 'acara tersimpan', await ev(`document.querySelector('#pesan-simpan').textContent`));
  cek(db.acara[0]?.style === gaya && db.acara[0]?.config.theme.font_display, 'gaya dan huruf tema ikut tersimpan', JSON.stringify(db.acara[0]?.config.theme));
  // 2. pemilik mengisi undangan
  await ev(`location.hash='#acara/ratri-galih/isi'`);
  cek(await sampai(`!!document.querySelector('.isi-form')`), 'formulir isi undangan terbuka');
  const bag = (j) => `[...document.querySelectorAll('.isi-form .bagian-isi')].find(b=>b.querySelector('legend')?.textContent==='${j}')`;
  await ev(`{${isian}const b=${bag('Mempelai')};const i=[...b.querySelectorAll('.mempelai')];[['Ratri Kusuma Dewi','Putri pertama Bapak Danu & Ibu Sari'],['Galih Aditama','Putra kedua Bapak Rahmat & Ibu Tuti']].forEach((d,k)=>{const x=i[k].querySelectorAll('input:not([type=file])');set(x[0],d[0]);set(x[1],d[1])})}`);
  await ev(`[...${bag('Cerita cinta')}.querySelectorAll('button')].find(b=>/template/i.test(b.textContent)).click()`);
  await ev(`{${isian}[...${bag('Cerita cinta')}.querySelectorAll('textarea')].forEach((x,i)=>set(x,'Cerita ke-'+(i+1)+' yang ditulis pemilik.'))}`);
  const unggah = async (ekspresi, file, apa) => {
    const n = db.berkas.size, { result } = await send('Runtime.evaluate', { expression: ekspresi }); await send('DOM.setFileInputFiles', { objectId: result.objectId, files: [file] });
    for (let i = 0; i < 60 && db.berkas.size === n; i++) await sleep(100); await sleep(250); cek(db.berkas.size === n + 1, `unggah ${apa}`);
  };
  await unggah(`${bag('Foto')}.querySelectorAll('input[type=file]')[0]`, foto[0], 'foto sampul');
  await unggah(`${bag('Foto')}.querySelectorAll('input[type=file]')[1]`, foto[1], 'foto pasangan');
  await unggah(`${bag('Cerita cinta')}.querySelectorAll('input[type=file]')[0]`, foto[2], 'foto cerita 1');
  await unggah(`${bag('Cerita cinta')}.querySelectorAll('input[type=file]')[1]`, foto[3], 'foto cerita 2');
  await ev(`${bag('Cerita cinta')}.scrollIntoView()`); await sleep(400); await shot('1-dasbor-cerita');
  await ev(`[...${bag('Cerita cinta')}.querySelectorAll('.baris-isi')][1].querySelector('.tombol-baris:last-child button').click()`); // cerita 2 dinaikkan: fotonya harus ikut
  await ev(`document.querySelector('.isi-form button[type=submit]').click()`); await sleep(900);
  const c = db.acara[0].config;
  cek(c.story?.length === 4 && c.story[0].title === 'Mulai dekat' && c.story[0].photo?.src && c.story[1].photo?.src && !c.story[2].photo, 'foto cerita tersimpan dan ikut saat urutan diubah', JSON.stringify(c.story));
  cek(c.photos?.cover?.src && c.photos?.hero?.src && c.couple?.[0]?.full_name, 'foto dan mempelai tersimpan');
  // 2b. jadwal per kelompok + pilihan warna
  await ev(`{${isian}const b=${bag('Jadwal acara')};const x=b.querySelectorAll('.baris-isi')[0].querySelectorAll('input');set(x[0],'Akad');set(x[1],'2027-08-14T09:00');set(x[3],'Rumah Rahasia')}`);
  await ev(`[...${bag('Jadwal acara')}.querySelectorAll('button')].find(b=>/Tambah acara/.test(b.textContent)).click()`);
  await ev(`{${isian}const r=${bag('Jadwal acara')}.querySelectorAll('.baris-isi');const y=r[1].querySelectorAll('input');set(y[0],'Resepsi');set(y[1],'2027-08-15T11:00');set(y[3],'Gedung');set(r[0].querySelector('.pilih-kelompok select'),'pilih')}`);
  await ev(`document.querySelector('.isi-form button[type=submit]').click()`); await sleep(500);
  cek(!db.acara[0].config.schedule.some((s) => s.title === 'Resepsi') && await ev(`/centang dulu kelompok/.test(document.querySelector('.isi-form').textContent)`), 'kelompok kosong ditolak, bukan terbuka untuk semua');
  await sampai(`${bag('Jadwal acara')}.querySelectorAll('.baris-isi')[0].querySelectorAll('.kelompok input').length === 2`);
  await ev(`${bag('Jadwal acara')}.querySelectorAll('.baris-isi')[0].querySelector('.kelompok input').click()`); await sleep(200);
  const rk = await ev(`[...document.querySelectorAll('.ringkas-kelompok li')].map((x)=>x.textContent).join('\\n')`); cek(/keluarga: Akad, Resepsi/.test(rk) && /teman: Resepsi/.test(rk) && /umum: Resepsi/.test(rk), 'ringkasan "yang dilihat tamu" benar', rk);
  await ev(`${bag('Jadwal acara')}.querySelector('.pilih-kelompok').scrollIntoView({block:'center'})`); await sleep(400); await shot('1b-dasbor-kelompok');
  await ev(`document.querySelector('.isi-form button[type=submit]').click()`); await sleep(700);
  cek(JSON.stringify(db.acara[0].config.schedule.map((s) => s.groups || null)) === '[["keluarga"],null]', 'kelompok tersimpan', JSON.stringify(db.acara[0].config.schedule));
  await ev(`location.hash='#acara/ratri-galih/tamu'`); await sleep(900);
  const wa = await ev(`[...document.querySelectorAll('#tamu-undangan a[href*="wa.me"]')].map(a=>decodeURIComponent(a.href))`); cek(wa.some((w) => /Dimas/.test(w) && /15 Agustus/.test(w)) && wa.some((w) => /Bapak Tamu/.test(w) && /14 Agustus/.test(w)), 'pesan WA memakai tanggal acara yang boleh dilihat tamu', JSON.stringify(wa).slice(0, 300));
  await ev(`{const b=document.querySelector('#blok-catin');b.open=true;b.querySelector('.tombol.utama').click()}`); await sampai(`!!document.querySelector('.pin-catin')`);
  const pc = await ev(`document.querySelector('#blok-catin a[href*="wa.me"]')?.href || ''`), pw = decodeURIComponent(pc); cek(pc.startsWith('https://wa.me/6281234567890?') && /PIN: 0412/.test(pw) && pw.includes('/undangan-digital/tamu-catin/#t=' + 'f'.repeat(36)), 'Buat PIN: pesan WA untuk pengantin', pw);
  // kode bersama hanya dari tombol, tidak bisa diketik
  const pintu = `document.querySelector('.pintu-tamu')`, tombol = (t) => ev(`[...${pintu}.querySelectorAll('button')].find((b) => b.textContent === '${t}').click()`), isiKode = () => ev(`${pintu}.querySelector('[name=pintu_kode]').value`);
  await ev(`${pintu}.open = true; ${pintu}.querySelector('[type=checkbox]').checked = true`); await tombol('Buat kode baru'); const k1 = await isiKode(); await tombol('Buat kode baru'); const k2 = await isiKode();
  await ev(`${pintu}.scrollIntoView()`); await sleep(400); await shot('1b-kode-bersama'); await tombol('Simpan pengaturan pintu'); await sleep(900);
  cek(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(k2) && k1 !== k2 && await ev(`${pintu}.querySelector('[name=pintu_kode]').readOnly`) && db.acara[0].config.pintu?.kode === k2, 'kode bersama dibuat tombol dan tersimpan', JSON.stringify(db.acara[0].config.pintu));
  await tombol('Tanpa kode'); await ev(`${pintu}.querySelector('[type=checkbox]').checked = false`); await tombol('Simpan pengaturan pintu'); await sleep(900); cek(db.acara[0].config.pintu?.kode === '' && db.acara[0].config.pintu.aktif === false, 'tanpa kode tersimpan');
  cek(wa.some((w) => /Bapak Tamu/.test(w) && /14 Agustus 2027 \(Akad\) dan .*15 Agustus 2027 \(Resepsi\)/.test(w)), 'pesan WA menyebut dua tanggal kalau akad dan resepsi beda hari', JSON.stringify(wa));
  await ev(`document.querySelector('#blok-catin').scrollIntoView()`); await sleep(400); await shot('1d-dasbor-pin');
  await ev(`location.hash='#acara/ratri-galih/atur'`); await sleep(700);
  const wpil = await ev(`(()=>{const i=[...document.querySelectorAll('#palet-isi input')];i[2]?.click();return {n:i.length,id:i[2]?.value,bebas:document.querySelector('#warna-bebas').hidden}})()`);
  await ev(`document.querySelector('#palet').scrollIntoView({block:'center'})`); await sleep(400); await shot('1c-dasbor-warna');
  await ev(`document.querySelector('#form-acara .tombol.utama').click()`); await sleep(800);
  cek(wpil.n === 5 && wpil.bebas && db.acara[0].config.theme.warna === wpil.id, 'pilihan warna tersimpan', JSON.stringify([wpil, db.acara[0].config.theme]));
  cek(db.acara[0].config.schedule[0].groups?.[0] === 'keluarga', 'menyimpan pengaturan tidak menghapus kelompok');
  await buka(`${ASAL}/undangan-digital/u/?e=ratri-galih`); await sampai(`!document.getElementById('cover').hidden && document.querySelector('#sched').children.length > 0`);
  const umum = await ev(`document.body.textContent`); cek(!/Akad|Rahasia/.test(umum) && /Resepsi/.test(umum) && /15 Agustus 2027/.test(umum) && !/14 Agustus/.test(umum), 'link umum: akad, alamat, dan tanggalnya tidak terlihat');
  cek(await ev(`getComputedStyle(document.body).getPropertyValue('--accent').trim().toLowerCase()`) === db.acara[0].config.theme.accent.toLowerCase(), 'warna pilihan benar-benar dipakai undangan');
  // 3. tamu membuka undangan
  await buka(`${ASAL}/undangan-digital/u/?e=ratri-galih&u=tamu1`);
  cek(await sampai(`!document.getElementById('cover').hidden && /Ratri/.test(document.querySelector('.cover-names').textContent)`), 'tamu melihat sampul dengan nama pengantin');
  cek(await ev(`/Bapak Tamu Uji/.test(document.querySelector('.cover-to').textContent)`), 'nama tamu tampil'); await sleep(1500); await shot('2-tamu-sampul');
  await ev(`document.getElementById('open').click()`); await sleep(1500); await ev(`[...document.querySelectorAll('button')].find(b=>/Lewati/.test(b.textContent))?.click()`); await sampai(`!document.getElementById('main').hidden`); await sleep(1200);
  const nFoto = await ev(`document.querySelectorAll('.story-foto img').length`); cek(nFoto === 2, 'dua foto cerita tampil', String(nFoto));
  for (const [n, q] of [['3-tamu-foto-utama', '.sec.hero'], ['4-tamu-cerita', '.sec.story'], ['5-tamu-konfirmasi', '.sec.rsvp']]) { await ev(`document.querySelector('${q}').scrollIntoView()`); await sleep(1800); await shot(n); }
  const pecah = await ev(`[...document.images].filter(i=>i.complete&&!i.naturalWidth&&i.getAttribute('src')).map(i=>i.src)`); cek(!pecah.length, 'tidak ada gambar rusak', JSON.stringify(pecah));
  // 4. tamu menjawab
  await ev(`{document.querySelector('#rsvp-form [value=yes]').click();document.querySelector('#rsvp-btn').click()}`); await sleep(900);
  cek(db.rsvp.length === 1, 'konfirmasi kehadiran sampai');
  await ev(`{const t=document.querySelector('#wish-text');t.value='Selamat ya!';t.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#wish-btn').click()}`); await sleep(900);
  cek(db.ucapan.length === 1, 'ucapan sampai');
  // 5. tema yang sudah dihapus: tidak ditawarkan, dan acara yang masih mencatatnya terbuka sebagai Gebyok Asri
  db.acara.push({ id: '99', slug: 'acara-lama', style: 'jawa', status: 'live', created_at: new Date().toISOString(), config: { names: ['Andi', 'Tenri'], date: '2027-01-10T09:00:00+08:00', label: 'Undangan Pernikahan', theme: { bg: '#ffffff' } } });
  await buka(`${ASAL}/pemilik/#baru`); await sampai(`document.querySelectorAll('#gaya option').length > 0 && !document.querySelector('#v-detail').hidden`);
  const pilihan = await ev(`[...document.querySelectorAll('#gaya option')].map(o=>o.value)`); cek(!pilihan.includes('jawa') && pilihan.includes('gebyok-asri'), 'tema lama tidak ditawarkan untuk acara baru', JSON.stringify(pilihan)); console.log('      pilihan sekarang:', pilihan.join(', '));
  await ev(`location.hash='#acara/acara-lama/atur'`); await sleep(1200); cek(await ev(`document.querySelector('#gaya').value`) === 'gebyok-asri', 'acara bertema terhapus terbuka sebagai Gebyok Asri');
  await ev(`document.querySelector('#form-acara .tombol.utama').click()`); await sleep(700); cek(db.acara.find((x) => x.id === '99').style === 'gebyok-asri', 'menyimpannya memindahkan ke Gebyok Asri');
  cek(!galat.length, 'tidak ada error JavaScript', JSON.stringify(galat.slice(0, 4)));
} catch (e) { cek(false, 'jalan sampai akhir', e.message); await shot('gagal').catch(() => {}); }
clearTimeout(batas); selesai();
