// Meja Penerima Tamu (paket "The Welcome Table", pilihan buku-tamu-digital = "meja-tamu").
// Alamat: meja/?e=<slug>&d=<kode perangkat>. Cari/pindai tamu undangan atau tambah tamu tanpa undangan, catat jumlah orang
// dan hadiahnya (jenis, foto, catatan, nominal bila klien mau). Setiap kunjungan disimpan dulu di tablet (IndexedDB) lalu dikirim.
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev;
  if (!BT.device) {
    $('#loading').hidden = true; $('#login').hidden = false;
    try { await BT.event(); await BT.look(true); } catch {}
    $('#login').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = $('#dev').value.replace(/[^a-z0-9]/gi, '');
      if (d) location.search = new URLSearchParams({ e: BT.slug, d, ...(new URLSearchParams(location.search).get('demo') ? { demo: '1' } : {}) }).toString();
    });
    return;
  }
  try { ev = await BT.event(); await BT.look(true); }
  catch (e) { return BT.gagal(e, 'Meja tamunya tidak ditemukan', 'Periksa link tablet dari tim Dua Kenari.'); }
  if (!BT.paket().meja) return BT.blocked('Belum termasuk paket', 'Paket acara ini belum termasuk Meja Penerima Tamu.');
  document.title = `Meja Tamu · ${BT.names()}`;
  $('#names').textContent = BT.names();
  $('#contoh').hidden = !ev.is_sample;
  $('#loading').hidden = true; $('#main').hidden = false;
  const bisu = $('.bt-bisu'); if (bisu) $('.mj-top').append(bisu);   // tombol suara di kepala halaman: tidak menutup daftar tamu

  const NOMINAL = BT.meja.nominal();
  document.querySelector('.mj-hadiah').hidden = BT.mati('hadiah');
  const JENIS = { amplop: 'Amplop', kado: 'Kado', transfer: 'Transfer', lainnya: 'Lainnya' };
  const uuid = () => crypto.randomUUID?.() || '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16));
  const net = (x) => x instanceof TypeError || !navigator.onLine;
  const show = (id) => ['#s-cari', '#s-tamu', '#s-ok'].forEach((s) => { $(s).hidden = s !== id; });
  const fail = (el, m) => { $(el).textContent = m || ''; $(el).hidden = !m; };
  const pesan = (x) => BT.ditutup(x) ? 'Pencatatan sedang dimatikan pemilik acara. Hubungi pemilik.'
    : /perangkat/.test(x.message) ? 'Kode perangkat salah. Hubungi kru Dua Kenari.'
    : /tamu tidak/i.test(x.message) ? 'Kode tamu tidak ditemukan. Coba cari dengan nama.'
    : /paket/.test(x.message) ? 'Paket acara ini belum termasuk Meja Penerima Tamu.'
    : /dicabut|menunggu persetujuan|belum terdaftar|waktu acara/.test(x.message) ? 'Akses HP ini dicabut atau QR sudah tidak berlaku. Hubungi pemilik acara.'
    : /daftar/.test(x.message) ? 'Tamu tidak ada di daftar. Panggil tuan rumah dulu.'
    : /sudah dipakai/.test(x.message) ? 'Nomor stempel ini sudah dipakai. Ganti nomornya.'
    : /Nomor hadiah/.test(x.message) ? `Nomor stempel harus berawalan ${POS || 'pos'}-, misalnya ${POS || 'A'}-12.` : 'Belum tersimpan. Coba lagi.';
  // Pos HP usher (label perangkat "Pos A"), mode tamu, dan nomor stempel hadiah berikutnya (A-38) yang diingat per HP.
  let INFO;
  try { INFO = await BT.meja.info(); }
  catch (x) {
    const m = String(x.message || '');
    if (!/HP|waktu acara/.test(m)) INFO = { pos: null, mode: 'santai', nomor: 0 };   // kode tablet lama / sinyal: tetap jalan
    else return gerbangHp(m);                                                       // QR pos: HP harus terdaftar & disetujui
  }
  const POS = INFO.pos, PRIVATE = INFO.mode === 'private', NK = `meja-nomor:${BT.slug}:${POS}`;
  if (POS) $('.mj-top .kicker').textContent = `Pos ${POS}${INFO.nama ? ` · ${INFO.nama}` : ''} · Meja penerima tamu`;
  if (PRIVATE) $('#walkin').textContent = 'Tamu tidak ada di daftar';
  const nomorBerikut = () => { const n = Math.max(INFO.nomor || 0, BT.store.get(NK, 0)) + 1; BT.store.set(NK, n); return `${POS}-${n}`; };

  // ---------- gerbang HP usher (QR pos): daftar -> tunggu persetujuan pemilik -> mulai ----------
  function gerbangHp(m) {
    ['#s-cari', '#s-tamu', '#s-ok', '.mj-stat'].forEach((s) => { $(s).hidden = true; }); $('#s-hp').hidden = false;   // angka meja baru tampil sesudah HP disetujui
    const tunggu = () => {
      $('#hp-form').hidden = true; $('#hp-tunggu').hidden = false; $('#hp-h').textContent = 'HP sudah terdaftar';
      const cek = setInterval(async () => { try { if (await BT.meja.statusHp() === 'disetujui') { clearInterval(cek); location.reload(); } } catch {} }, 4000);
    };
    if (/menunggu/.test(m)) return tunggu();
    if (/dicabut|waktu acara/.test(m)) {
      $('#hp-form').hidden = true; $('#hp-h').textContent = /dicabut/.test(m) ? 'HP ini sudah dicabut' : 'QR ini sudah tidak berlaku';
      $('#hp-p').textContent = /dicabut/.test(m) ? 'Pemilik acara mencabut akses HP ini. Hubungi pemilik acara kalau ini keliru.'
        : 'QR pos hanya berlaku sehari sebelum sampai pagi sesudah hari acara. Minta QR baru ke pemilik acara.';
      return;
    }
    $('#hp-form').addEventListener('submit', async (e) => {
      e.preventDefault(); fail('#hp-err');
      const nama = $('#hp-nama').value.trim();
      if (!nama) { fail('#hp-err', 'Tulis nama dulu.'); $('#hp-nama').focus(); return; }
      $('#hp-kirim').disabled = true;
      try { const st = await BT.meja.daftarHp(nama); if (st === 'disetujui') return location.reload(); tunggu(); }
      catch (x) { fail('#hp-err', /waktu acara/.test(x.message) ? 'QR ini sudah tidak berlaku.' : /Terlalu banyak/.test(x.message) ? 'Terlalu banyak HP menunggu di pos ini. Hubungi pemilik acara.' : net(x) ? 'Sinyal lemah. Coba lagi.' : 'Belum terdaftar. Coba lagi.'); }
      finally { $('#hp-kirim').disabled = false; }
    });
    $('#hp-nama').focus();
  }

  // ---------- catatan tablet ini: kunjungan yang sudah dicatat (untuk angka di atas & "baru tercatat") ----------
  const LOG = `meja-log:${BT.slug}`;
  const log = () => BT.store.get(LOG, {});
  function catatLokal(v, nama) {
    const l = log(), r = l[v.id] || { id: v.id, code: v.code || null, n: 0 };
    Object.assign(r, { nama: nama || r.nama || v.nama || `Kode ${v.code}`, pax: v.pax, at: new Date().toISOString(), asal: v.asal || null });
    r.n += v.hadiah.length;
    l[v.id] = r; BT.store.set(LOG, l); angka();
  }
  function angka() {
    const l = Object.values(log());
    const isi = (s, v) => {   // angka yang bertambah berdenyut sekali (CSS .naik; diam di reduced-motion)
      const e = $(s), lama = e.textContent; if (lama === String(v)) return;
      e.textContent = v; if (Number(v) > Number(lama)) { e.classList.remove('naik'); void e.offsetWidth; e.classList.add('naik'); }
    };
    isi('#n-tamu', l.length);
    isi('#n-orang', l.reduce((a, r) => a + (r.pax || 1), 0));
    isi('#n-hadiah', l.reduce((a, r) => a + r.n, 0));
    const baru = l.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
    $('#baru').innerHTML = baru.map((r) => `<li><button type="button" data-id="${r.id}"><span>${BT.esc(r.nama)}</span>
      <span class="tag">${r.pax} orang · ${r.n ? `${r.n} hadiah` : 'tanpa hadiah'}</span></button></li>`).join('')
      || '<li class="muted">Belum ada tamu.</li>';
    $('#unduh-catatan').hidden = !l.length;
  }
  angka();
  $('#baru').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-id]'); if (!b) return;
    const r = log()[b.dataset.id];
    buka({ id: r.id, code: r.code, nama: r.nama, asal: r.asal, pax: r.pax, lama: r.n });
  });

  // ---------- cari / kode / pindai ----------
  let t;
  $('#q').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      fail('#err');
      const q = $('#q').value;
      try {
        const r = await BT.checkin.search(q);
        $('#hasil').innerHTML = r.map((g) => `<li><button type="button" data-code="${BT.esc(g.code)}" data-name="${BT.esc(g.name)}"><span>${BT.esc(g.name)}</span>${g.checked_in ? '<span class="tag">sudah hadir · tambah hadiah</span>' : ''}</button></li>`).join('')
          || (q.trim().length >= 2 ? '<li class="muted">Nama tidak ditemukan. Coba sebagian nama, pakai kode undangan, atau tambah sebagai tamu tanpa undangan.</li>' : '');
      } catch (x) { fail('#err', net(x) ? 'Pencarian butuh sinyal. Tamu tetap bisa dicatat lewat “Tamu tanpa undangan”.' : pesan(x)); }
    }, 250);
  });
  const dariKode = (code, nama) => {
    code = String(code).toLowerCase().trim();
    const lama = Object.values(log()).find((r) => r.code === code);
    buka(lama ? { id: lama.id, code, nama: lama.nama, pax: lama.pax, lama: lama.n } : { id: uuid(), code, nama: nama || ev.demo_guests?.[code] || null, pax: 1, lama: 0 });
  };
  $('#hasil').addEventListener('click', (e) => { const b = e.target.closest('button[data-code]'); if (b) dariKode(b.dataset.code, b.dataset.name); });
  $('#kode-form').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#kode').value.trim(); if (c) dariKode(c); });
  $('#walkin').onclick = () => buka({ id: uuid(), code: null, nama: '', asal: null, pax: 1, lama: 0 });

  BT_PINDAI.alat((code) => { window.BT_RASA?.getar(15); window.BT_RASA?.ding(); dariKode(code); }); // pemindai QR USB/Bluetooth
  if (BT_PINDAI.bisa) {   // BarcodeDetector, atau jsQR di iPad/iPhone (bersama/pindai.js)
    $('#scan-btn').hidden = false;
    let stream, timer;
    const stop = () => { clearInterval(timer); stream?.getTracks().forEach((x) => x.stop()); stream = null; $('#scan').hidden = true; $('#scan-btn').textContent = 'Pindai QR undangan'; };
    $('#scan-btn').onclick = async () => {
      if (stream) return stop();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        $('#video').srcObject = stream; $('#scan').hidden = false; $('#scan-btn').textContent = 'Tutup kamera';
        const baca = await BT_PINDAI.detektor();
        timer = setInterval(async () => {
          const teks = await baca($('#video')).catch(() => null);
          if (!teks) return;
          const code = BT_PINDAI.kode(teks);
          window.BT_RASA?.getar(15); window.BT_RASA?.ding();   // QR terbaca: getar + ding seketika
          stop(); dariKode(code);
        }, 400);
      } catch { stop(); fail('#err', 'Kamera belum bisa dibuka. Cari dengan nama atau ketik kodenya.'); }
    };
  }

  // ---------- form tamu ----------
  let cur;
  function buka(v) {
    cur = v; fail('#t-err'); fail('#err');
    const walk = !v.code;
    $('#t-jenis').textContent = walk ? 'Tamu tanpa undangan' : v.lama || Object.values(log()).some((r) => r.id === v.id) ? 'Sudah hadir · tambah hadiah' : 'Tamu undangan';
    $('#t-nama').textContent = walk ? '' : v.nama || `Kode ${v.code}`;
    $('#t-nama').hidden = walk;
    // Kode dari pemindai belum membawa nama. Diambil di belakang; Simpan tidak menunggu, dan jawaban untuk tamu sebelumnya diabaikan.
    if (!walk && (!v.nama || v.nama === `Kode ${v.code}`)) BT.checkin.nama(v.code).then((n) => { if (n && cur === v) $('#t-nama').textContent = v.nama = n; }).catch(() => {});
    $('#t-nama-wrap').hidden = !walk; $('#t-asal-wrap').hidden = !walk;
    $('#t-private').hidden = !(walk && PRIVATE); $('#t-izin').checked = false;
    pilihPihak(v.pihak);
    $('#t-nama-in').value = walk ? v.nama || '' : '';
    pilihAsal(v.asal);
    setPax(v.pax || 1);
    $('#t-hadiah-lama').textContent = v.lama ? `(${v.lama} sudah tercatat)` : '';
    $('#hadiah-list').innerHTML = '';
    show('#s-tamu');
    (walk && !v.nama ? $('#t-nama-in') : $('#pax-plus')).focus();
  }
  function pilihAsal(a) { cur.asal = a || null; document.querySelectorAll('[data-asal]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.asal === cur.asal))); }
  document.querySelectorAll('[data-asal]').forEach((b) => { b.onclick = () => pilihAsal(cur.asal === b.dataset.asal ? null : b.dataset.asal); });
  function pilihPihak(a) { cur.pihak = a || null; document.querySelectorAll('[data-pihak]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.pihak === cur.pihak))); }
  document.querySelectorAll('[data-pihak]').forEach((b) => { b.onclick = () => pilihPihak(cur.pihak === b.dataset.pihak ? null : b.dataset.pihak); });
  function setPax(n) { cur.pax = Math.min(50, Math.max(1, n)); $('#pax').textContent = cur.pax; $('#pax-min').disabled = cur.pax <= 1; }
  $('#pax-min').onclick = () => setPax(cur.pax - 1);
  $('#pax-plus').onclick = () => setPax(cur.pax + 1);
  $('#batal').onclick = kembali;

  // Hadiah: setiap kartu menyimpan fotonya sendiri (sudah diperkecil) di properti _blob.
  document.querySelectorAll('[data-jenis]').forEach((b) => { b.onclick = () => tambahHadiah(b.dataset.jenis); });
  function tambahHadiah(jenis) {
    const li = $('#tpl-hadiah').content.firstElementChild.cloneNode(true);
    li.dataset.jenis = jenis; li.dataset.id = uuid();
    li.querySelector('.mj-h-jenis').textContent = JENIS[jenis];
    const nom = li.querySelector('.mj-h-nominal');
    nom.hidden = !NOMINAL || jenis === 'kado';
    nom.addEventListener('input', () => { const d = nom.value.replace(/\D/g, '').slice(0, 12); nom.value = d ? `Rp ${Number(d).toLocaleString('id-ID')}` : ''; });
    li.querySelector('.mj-h-x').onclick = () => { li.remove(); };
    if (POS) { li.querySelector('.mj-h-nomor-wrap').hidden = false; li.querySelector('.mj-h-nomor').value = nomorBerikut(); } // stempel fisik A-38
    const file = li.querySelector('input[type=file]'), lbl = li.querySelector('.mj-foto');
    file.addEventListener('change', async () => {
      const f = file.files?.[0]; if (!f) return;
      try {
        li._blob = await kecilkan(f);
        let img = lbl.querySelector('img'); if (!img) { img = document.createElement('img'); img.alt = `Foto ${JENIS[jenis].toLowerCase()}`; lbl.appendChild(img); }
        if (img.src) URL.revokeObjectURL(img.src);
        img.src = URL.createObjectURL(li._blob); lbl.querySelector('.mj-foto-kosong').hidden = true;
      } catch { fail('#t-err', 'Foto belum bisa dibaca. Coba ambil lagi.'); }
    });
    $('#hadiah-list').appendChild(li);
    li.querySelector('.mj-h-catatan').focus({ preventScroll: true });
    li.scrollIntoView({ block: 'nearest', behavior: BT.reduce ? 'auto' : 'smooth' });
  }
  // Foto kamera tablet bisa 5-12 MB; diperkecil ke sisi terpanjang 1600 px JPEG supaya cepat terkirim di sinyal gedung.
  async function kecilkan(f) {
    const bmp = await createImageBitmap(f, { imageOrientation: 'from-image' });
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * s), height: Math.round(bmp.height * s) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
    return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no()), 'image/jpeg', 0.82));
  }

  $('#s-tamu').addEventListener('submit', async (e) => {
    e.preventDefault(); fail('#t-err');
    if (!cur.code) {
      cur.nama = $('#t-nama-in').value.trim();
      if (!cur.nama) { fail('#t-err', 'Tulis nama tamu dulu.'); $('#t-nama-in').focus(); return; }
    }
    if (!cur.code && PRIVATE && !$('#t-izin').checked) { fail('#t-err', 'Tamu tidak ada di daftar. Panggil tuan rumah, lalu centang "Diizinkan tuan rumah".'); $('#t-izin').focus(); return; }
    const hadiah = [...$('#hadiah-list').children].map((li) => {
      const n = li.querySelector('.mj-h-nominal').value.replace(/\D/g, '');
      return { id: li.dataset.id, jenis: li.dataset.jenis, blob: li._blob || null, catatan: li.querySelector('.mj-h-catatan').value.trim() || null,
        nominal: NOMINAL && n ? Number(n) : null, nomor: POS ? li.querySelector('.mj-h-nomor').value.trim().toUpperCase().replace(/\s+/g, '') || null : null };
    });
    const salahNomor = hadiah.find((h) => h.nomor && !new RegExp(`^${POS}-\\d{1,4}$`).test(h.nomor));
    if (salahNomor) { fail('#t-err', `Nomor stempel harus berawalan ${POS}-, misalnya ${POS}-12.`); return; }
    if (new Set(hadiah.map((h) => h.nomor).filter(Boolean)).size < hadiah.filter((h) => h.nomor).length) { fail('#t-err', 'Ada dua hadiah dengan nomor stempel yang sama.'); return; }
    const v = { id: cur.id, code: cur.code, nama: cur.nama, asal: cur.asal, pax: cur.pax, pihak: cur.pihak, izin: !cur.code && PRIVATE && $('#t-izin').checked, hadiah, t: Date.now() };
    $('#simpan').disabled = true;
    let nama = cur.nama, offline = false, r = null;
    try {
      await BT.meja.antre.simpan(v);
      // catatan lama tamu ini yang belum terkirim ikut jumlah orang terbaru, supaya tidak menimpanya saat terkirim belakangan
      for (const x of await BT.meja.antre.list()) if (x.id === v.id && x.k !== v.k) await BT.meja.antre.simpan({ ...x, pax: v.pax, pihak: v.pihak || x.pihak });
      r = await BT.meja.kirim(v);
      await BT.meja.antre.selesai(v); nama = r?.name || nama;
    } catch (x) {
      if (!net(x)) { await BT.meja.antre.selesai(v).catch(() => {}); fail('#t-err', pesan(x)); $('#simpan').disabled = false; return; }
      offline = true;
    }
    $('#simpan').disabled = false;
    catatLokal(v, nama);
    selesai(nama || `Kode ${cur.code}`, v, offline, r);
    antrean();
  });

  function selesai(nama, v, offline, r) {
    const nomor = v.hadiah.map((h) => h.nomor).filter(Boolean);
    $('#ok-h').textContent = `${nama} tercatat`;
    // nomor stempel dibuat besar seperti label kertas: usher membacanya sambil menempel stempel di kado
    $('#ok-nomor').hidden = !nomor.length;
    $('#ok-nomor').innerHTML = nomor.length ? `<p class="lbl">Tempel stempel</p><div>${nomor.map((x) => `<span class="mj-stempel">${BT.esc(x)}</span>`).join('')}</div>` : '';
    // tamu undangan yang sudah masuk lewat pos lain: usher langsung tahu
    const lain = r && r.first === false && r.pos_awal && r.pos_awal !== POS ? ` · sudah tercatat di Pos ${r.pos_awal}${r.at_awal ? `, ${BT.fmt(r.at_awal, { hour: '2-digit', minute: '2-digit' })}` : ''}` : '';
    $('#ok-p').textContent = `${v.pax} orang${v.hadiah.length ? ` · ${v.hadiah.length} hadiah` : ''}${lain}${offline ? ' · tersimpan di HP, terkirim otomatis saat sinyal kembali (belum tersinkron)' : ''}`;
    const lama = nomor.length || (r && r.first === false) ? 3500 : 2200;   // waktu membaca nomor stempel
    $('#s-ok').style.setProperty('--lama', `${lama}ms`);   // garis waktu di bawah: kapan layar kembali sendiri
    show('#s-ok'); $('#s-ok').focus();
    setTimeout(kembali, lama);
  }
  function kembali() {
    show('#s-cari'); $('#q').value = ''; $('#kode').value = ''; $('#hasil').innerHTML = ''; fail('#err');
    $('#hadiah-list').querySelectorAll('img').forEach((i) => URL.revokeObjectURL(i.src));
    $('#q').focus();
  }

  // ---------- antrean offline ----------
  let jalan;
  const flush = () => (jalan ||= kirimAntre().finally(() => { jalan = null; }));
  async function kirimAntre() {
    try {
      if (!navigator.onLine) return;
      for (const v of await BT.meja.antre.list()) {
        if (v.gagal) continue;
        try { const r = await BT.meja.kirim(v); await BT.meja.antre.selesai(v); if (r?.name) { const l = log(); if (l[v.id]) { l[v.id].nama = r.name; BT.store.set(LOG, l); } } }
        catch (x) { if (net(x)) break; v.gagal = pesan(x); await BT.meja.antre.simpan(v); }
      }
    } finally { await antrean(); angka(); }
  }
  async function antrean() {
    const l = await BT.meja.antre.list(), gagal = l.filter((v) => v.gagal), tunggu = l.length - gagal.length;
    $('#antre').hidden = !l.length; $('#antre').classList.toggle('gagal', !!gagal.length); $('#antre-aksi').hidden = !l.length;
    const teks = [tunggu && `${tunggu} catatan menunggu sinyal, aman di HP ini.`,
      gagal.length && `${gagal.length} catatan ditolak server. ${[...new Set(gagal.map((v) => v.gagal))].filter((a) => !/^Belum tersimpan/.test(a)).join(' ')} Jangan hapus data HP ini. Kalau tetap ditolak, unduh catatannya.`].filter(Boolean).join(' ').replace(/ {2,}/g, ' ');
    if ($('#antre-p').textContent !== teks) $('#antre-p').textContent = teks;   // pembaca layar tidak mengulang kalimat yang sama tiap 20 detik
  }
  $('#kirim-lagi').onclick = async () => {
    const b = $('#kirim-lagi'); b.disabled = true; b.textContent = 'Mengirim…';
    try {
      await jalan;
      for (const v of await BT.meja.antre.list()) if (v.gagal) { delete v.gagal; await BT.meja.antre.simpan(v); }
      await flush();
      if (!(await BT.meja.antre.list()).length) { $('#antre-p').textContent = 'Semua catatan sudah terkirim.'; $('#antre').hidden = false; }
    } finally { b.disabled = false; b.textContent = 'Coba kirim lagi'; }
  };
  // Cadangan kalau server menolak atau mati: semua tamu yang dicatat HP ini. Rincian hadiah hanya ada untuk yang belum terkirim.
  async function unduhCatatan() {
    const antre = await BT.meja.antre.list(), l = log();
    for (const v of antre) l[v.id] ||= { id: v.id, code: v.code, nama: v.nama || `Kode ${v.code}`, asal: v.asal, pax: v.pax, n: v.hadiah.length, at: new Date(v.t).toISOString() };
    const kepala = ['Nama', 'Kode undangan', 'Asal', 'Pihak', 'Jumlah orang', 'Jam dicatat', 'Jumlah hadiah', 'Status', 'Alasan ditolak', 'Nomor stempel', 'Jenis hadiah', 'Catatan', 'Foto', ...(NOMINAL ? ['Nominal'] : [])];
    const baris = Object.values(l).sort((a, b) => a.at.localeCompare(b.at)).flatMap((r) => {
      const tamu = (v) => [r.nama, r.code || '', r.asal || '', v?.pihak || '', r.pax || 1, BT.fmt(r.at, { dateStyle: 'short', timeStyle: 'short' }), r.n, !v ? 'terkirim' : v.gagal ? 'ditolak server' : 'menunggu sinyal', v?.gagal || ''];
      const belum = antre.filter((v) => v.id === r.id);
      return belum.length ? belum.flatMap((v) => (v.hadiah.length ? v.hadiah : [null]).map((h) => [...tamu(v), h?.nomor || '', h ? JENIS[h.jenis] : '', h?.catatan || '', h?.blob ? 'masih di HP ini' : '', ...(NOMINAL ? [h?.nominal ?? ''] : [])])) : [tamu()];
    });
    BT.unduhCsv(`catatan-meja-${BT.slug}-${POS || 'tablet'}-${BT.fmt(new Date(), { hour: '2-digit', minute: '2-digit' }).replace(/\D/g, '')}.csv`, [kepala, ...baris]);
  }
  $('#unduh-antre').onclick = $('#unduh-catatan').onclick = unduhCatatan;
  addEventListener('online', flush); setInterval(flush, 20000); antrean(); flush();

  BT.kiosk();   // layar penuh, tidak mati, keluar dengan kode perangkat
  $('#q').focus();
})();
