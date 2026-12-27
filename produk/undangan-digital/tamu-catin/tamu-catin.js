// Halaman tamu untuk catin: tamu-catin/#t=<token tagihan> + PIN. Token di bagian # supaya tidak terkirim ke server mana pun.
// Semua data lewat catin_data / catin_ubah (supabase/catin.sql); batas HP, PIN, dan hak ubah diperiksa di server. Tanpa database: contoh.js.
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, attrs = {}, ...isi) => { const e = Object.assign(document.createElement(tag), attrs); e.append(...isi); return e; };
  const C = window.UNDANGAN_CONFIG || {}, contoh = !C.SUPABASE_URL || new URLSearchParams(location.search).has('contoh') ? window.DK_CONTOH : null;
  const token = new URLSearchParams(location.hash.slice(1)).get('t') || '', SIMPAN = `catin:${token.slice(0, 12)}`;
  // keamanan: halaman asli tidak boleh tampil di dalam bingkai situs lain (clickjacking)
  if (!contoh) try { if (top !== self && top.location.origin !== location.origin) throw 0; } catch { document.documentElement.style.display = 'none'; return; }
  addEventListener('hashchange', () => location.reload());
  const simpanan = (gudang, akhir) => ({ baca: () => { try { return window[gudang].getItem(SIMPAN + akhir) || ''; } catch { return ''; } }, tulis: (v) => { if (!contoh) try { v ? window[gudang].setItem(SIMPAN + akhir, v) : window[gudang].removeItem(SIMPAN + akhir); } catch {} } });
  const ingatPin = simpanan('sessionStorage', ''), draf = simpanan('localStorage', ':draf'); // PIN hilang saat tab ditutup; nama yang belum terkirim tidak

  const HP_MAKS = 10, ORANG_MAKS = 20;
  const GRUP = { akad: 'Akad saja', resepsi: 'Resepsi saja', keduanya: 'Akad + resepsi' };
  const STATUS = { baru: 'Belum dikirim', terkirim: 'Sudah dikirim', dibuka: 'Sudah dibuka', tidak: 'Tidak bisa hadir' };
  const belumJawab = (t) => t.status === 'terkirim' || t.status === 'dibuka';
  const SARING = [['semua', 'Semua', () => true], ['baru', 'Belum dikirim', (t) => t.status === 'baru' || t.link_baru], ['jawab', 'Belum jawab', (t) => belumJawab(t) && !t.link_baru], ['hadir', 'Akan hadir', (t) => t.status === 'hadir'], ['tidak', 'Tidak hadir', (t) => t.status === 'tidak']];
  const amplop = (s) => {
    const tutup = '<path class="amplop" d="M3 11h46v30H3z"/><path class="amplop" d="M3 11l23 17 23-17"/>';
    const buka = '<path class="amplop" d="M3 17L26 2l23 15v24H3z"/><path class="surat" d="M9 9h34v24H9z"/><path class="amplop" d="M3 17l23 14 23-14v24H3z"/>';
    const segel = '<circle class="segel" cx="26" cy="28" r="6"/>';
    return `<svg viewBox="0 0 52 44" aria-hidden="true">${{ baru: tutup, terkirim: tutup + segel, dibuka: buka, tidak: buka, hadir: `${buka}<circle class="segel" cx="26" cy="31" r="8"/><path class="centang" d="M22 31l3 3 5-6"/>` }[s]}</svg>`;
  };

  const rapi = (s) => String(s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  const nomor = (s) => { let d = String(s).replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`; return /^62\d{8,13}$/.test(d) ? d : ''; };
  // "Bapak Rudi 0812 3456 7890" -> nama + nomor; angka pendek ("Meja 12") tetap bagian nama
  const pisah = (baris) => { const m = rapi(baris).match(/^(.*?)[\s,;:-]*((?:\+?62|0)8[\d\s-]{7,})$/); return m && nomor(m[2]) ? { nama: rapi(m[1]), hp: nomor(m[2]) } : { nama: rapi(baris), hp: '' }; };

  let pin = '', data = null, tunda = null, saring = 'semua', dipilih = null, batas = 2, orang = 2, pesan = '', pengingat = '';
  const baruMasuk = new Set(); // tamu yang baru ditulis tampil paling atas sampai halaman ditutup

  // ---------- jadwal ----------
  const waktu = (v, gaya) => new Date(`${String(v).slice(0, 10)}T12:00:00+08:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Makassar', ...gaya });
  const panjang = (v) => waktu(v, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), pendek = (v) => waktu(v, { weekday: 'short', day: 'numeric', month: 'short' });
  const acara = (g) => (data?.jadwal?.[g || 'keduanya'] || []).filter((s) => /^\d{4}-\d{2}-\d{2}/.test(s.start || ''));
  const hari = (g) => [...new Set(acara(g).map((s) => s.start.slice(0, 10)))].sort();
  const dan = (a) => (a.length > 2 ? `${a.slice(0, -1).join(', ')}, dan ${a.at(-1)}` : a.join(' dan '));
  const judul = (t) => String(t || 'acara').replace(/\b(Akad|Nikah|Resepsi|Ijab|Kabul|Pemberkatan)\b/g, (k) => k.toLowerCase());
  const jadwal = (g) => dan(hari(g).map((h) => `${dan(acara(g).filter((s) => s.start.startsWith(h)).map((s) => judul(s.title)))} pada ${panjang(h)}`)) || 'hari bahagia kami';
  const terbagi = () => JSON.stringify(data.jadwal?.akad) !== JSON.stringify(data.jadwal?.resepsi);

  // ---------- server ----------
  async function rpc(fn, args) {
    if (contoh) return contoh.panggil(fn, args);
    const henti = new AbortController(), t = setTimeout(() => henti.abort(), 15000); let r;
    try {
      r = await fetch(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', cache: 'no-store', signal: henti.signal, keepalive: JSON.stringify(args).length < 30000, // tetap terkirim saat WhatsApp terbuka
        headers: { ...(C.SKEMA || {}), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
    } catch { throw new Error('Sinyal putus. Periksa internet lalu coba lagi.'); } finally { clearTimeout(t); }
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw new Error(r.status < 500 && j?.message ? j.message : 'Server sedang sibuk. Coba lagi sebentar.');
    return j;
  }
  // Satu per satu, berurutan. Jawaban server menggantikan isi layar hanya kalau tidak ada ubahan lain yang masih berjalan.
  let antre = Promise.resolve(), jalan = 0;
  function kirimServer(aksi, isi) {
    jalan += 1;
    const p = antre.then(() => rpc('catin_ubah', { p_token: token, p_pin: pin, p_aksi: aksi, p_isi: isi })); antre = p.catch(() => {});
    return p.finally(() => { jalan -= 1; }).then((d) => { if (!d.ok) { keluar(d); throw Object.assign(new Error('PIN'), { pin: true }); } if (!jalan) data = d; return d; });
  }
  // Tampil dulu, kirim di belakang; gagal = layar kembali seperti semula dan orangnya diberi tahu.
  async function langsung(aksi, isi, terap) {
    const dulu = data; data = structuredClone(data); terap(data);
    try { await kirimServer(aksi, isi); gambar(); return true; } catch (e) { if (!e.pin) { data = dulu; gambar(); kabar(`Belum tersimpan. ${e.message}`); } return false; }
  }
  // Yang tidak bisa dibatalkan server (hapus, keluarkan HP, izin) baru dikirim setelah jendela "Urungkan" lewat atau halaman ditinggalkan.
  function nanti(aksi, isi, terap, teks) {
    lunasi(); const x = tunda = { aksi, isi, terap, jam: setTimeout(() => { if (tunda === x) lunasi(); }, 10000) };
    gambar(); kabar(teks, () => { if (tunda !== x) return; clearTimeout(x.jam); tunda = null; gambar(); });
  }
  async function lunasi() { if (!tunda) return; const x = tunda; tunda = null; clearTimeout(x.jam); $('#kabar button').hidden = true; await langsung(x.aksi, x.isi, x.terap); }
  const cari = (d, id) => d.tamu.find((t) => t.id === id);
  const tanpaIzin = (d, id) => { d.izin = d.izin.filter((x) => x.tamu !== id); };

  let terakhir = 0;
  async function segar(paksa = true) {
    if (!data || jalan || tunda || (!paksa && (document.hidden || Date.now() - terakhir < 20000))) return;
    terakhir = Date.now();
    try { const d = await rpc('catin_data', { p_token: token, p_pin: pin }); if (!d.ok) return keluar(d); if (jalan || tunda || JSON.stringify(d) === JSON.stringify(data)) return; data = d; gambarTanggal(); gambar(); } catch {} // sinyal putus: layar lama tetap dipakai
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) { lunasi(); simpanPesan(); } else segar(false); });
  addEventListener('pagehide', () => { lunasi(); simpanPesan(); });
  setInterval(() => segar(false), 60000);

  // ---------- daftar ----------
  const link = (t) => (contoh ? contoh.link(t) : new URL(`/u/${encodeURIComponent(data.style)}?e=${encodeURIComponent(data.slug)}&u=${encodeURIComponent(t.kode)}`, location.href).href);
  const isiPesan = (t, teks = pesan) => teks.replaceAll('{nama}', () => t.nama).replaceAll('{jadwal}', () => jadwal(t.acara)).replaceAll('{link}', () => link(t));
  function lihat() {
    let d = data; if (tunda) { d = structuredClone(data); tunda.terap(d); }
    const tamu = d.tamu.map((t) => ({ ...t, status: t.hadir === true ? 'hadir' : t.hadir === false ? 'tidak' : t.dibuka ? 'dibuka' : t.terkirim ? 'terkirim' : 'baru' }));
    return { ...d, tamu: [...tamu.filter((t) => baruMasuk.has(t.id)), ...tamu.filter((t) => !baruMasuk.has(t.id))] };
  }
  function ket(t, mode) {
    if (t.link_baru) return 'Link baru belum dikirim';
    if (t.status === 'hadir') return `Akan hadir, ${t.datang || 1} orang`;
    const s = t.status !== 'dibuka' ? STATUS[t.status] : mode === 'kunci' && t.dibuka <= t.batas ? `Dibuka ${t.dibuka} dari ${t.batas} HP` : `Dibuka di ${t.dibuka} HP`;
    return t.diingatkan && belumJawab(t) ? `${s}, sudah diingatkan` : s;
  }
  // Satu tombol per tamu, sesuai langkah berikutnya: undang, ingatkan, atau kirim ulang
  function kirim(t) {
    const perdana = t.status === 'baru' || t.link_baru, ingat = !perdana && belumJawab(t);
    return { teks: t.link_baru ? 'Kirim link baru' : perdana ? 'Kirim WA' : ingat ? 'Ingatkan' : 'Kirim lagi', isi: isiPesan(t, ingat ? pengingat : pesan), utama: perdana,
      sudah: () => {
        if (!perdana && !ingat) return;
        const aksi = ingat ? 'ingatkan' : 'terkirim', tandai = (v) => (d) => { const x = cari(d, t.id); if (ingat) x.diingatkan = v; else Object.assign(x, { terkirim: v, link_baru: false }); };
        const hasil = langsung(aksi, { id: t.id }, tandai('1'));
        setTimeout(gambar, 300); // tautannya baru diganti setelah WhatsApp terbuka
        kabar(ingat ? `${t.nama} ditandai sudah diingatkan.` : `${t.nama} ditandai terkirim.`, t.link_baru ? null : async () => { if (await hasil) { const p = langsung(aksi, { id: t.id, batal: true }, tandai(null)); gambar(); await p; } });
      } };
  }

  let jam;
  function kabar(teks, urungkan) {
    const k = $('#kabar'), b = k.querySelector('button');
    k.querySelector('span').textContent = teks; b.hidden = !urungkan;
    b.onclick = () => { k.classList.remove('ada'); urungkan(); };
    k.classList.add('ada'); clearTimeout(jam); jam = setTimeout(() => k.classList.remove('ada'), urungkan ? 10000 : 5000);
  }

  function gambar() {
    if (!data) return;
    const { tamu, izin, mode, tutup } = lihat(), q = $('#cari').value.trim().toLowerCase(), cocok = SARING.find((s) => s[0] === saring)[2], bagi = terbagi();
    const fokus = document.activeElement?.dataset?.saring;
    $('#saring').replaceChildren(...SARING.map(([id, label, f]) => {
      const b = el('button', { type: 'button', onclick: () => { saring = id; gambar(); } }, el('b', { textContent: tamu.filter(f).length }), label);
      b.dataset.saring = id; b.setAttribute('aria-pressed', id === saring); return b;
    }));
    if (fokus) $(`[data-saring="${fokus}"]`).focus();
    const tampil = tamu.filter((t) => cocok(t) && t.nama.toLowerCase().includes(q));
    $('#daftar').replaceChildren(...tampil.map((t) => {
      const li = el('li'), k = kirim(t); li.innerHTML = amplop(t.status);
      li.append(
        el('button', { type: 'button', className: 'nama', onclick: () => buka(t) }, el('b', { textContent: t.nama }), el('span', { className: 'kecil', textContent: ket(t, mode) }),
          ...(mode === 'pantau' && t.dibuka > t.batas ? [el('span', { className: 'lebih', textContent: `Dibuka di ${t.dibuka} HP, batasnya ${t.batas}` })] : []),
          el('span', { className: 'kecil' }, bagi && t.acara ? `${GRUP[t.acara]} · ` : '', el('u', { textContent: 'Ubah' }))),
        el('a', { className: k.utama ? 'utama' : 'garis', target: '_blank', rel: 'noopener', textContent: k.teks, ariaLabel: `${k.teks}: ${t.nama}, lewat WhatsApp`,
          href: `https://wa.me/${t.hp || ''}?text=${encodeURIComponent(k.isi)}`, onclick: k.sudah }));
      return li;
    }));
    const k = $('#kosong'); k.hidden = tampil.length > 0;
    k.textContent = !tamu.length ? 'Belum ada tamu. Tulis nama pertama di atas.' : q ? 'Tidak ada nama yang cocok. Coba tulis sebagian namanya saja.' : 'Belum ada tamu di bagian ini.';
    $('#tambah').hidden = tutup; $('#tutup').hidden = !tutup; $(`#m-${mode}`).checked = true;
    document.querySelectorAll('.pilih-acara').forEach((f) => { f.hidden = !bagi; });
    $('#izin').hidden = mode !== 'kunci' || !izin.length;
    $('#mode-bantu').textContent = mode === 'kunci' ? 'Tiap undangan punya batas HP. Kalau lebih, orangnya minta izin dulu dan kalian yang memutuskan.' : 'Siapa pun yang menerima link bisa membukanya. Kalian diberi tahu kalau satu link dibuka di banyak HP.';
    $('#izin-daftar').replaceChildren(...izin.map((x) => {
      const t = tamu.find((y) => y.id === x.tamu);
      return el('li', {}, el('p', {}, el('b', { textContent: x.siapa }), ` ingin membuka undangan milik ${t.nama}.`), el('p', { className: 'kecil', textContent: `Link itu sudah dibuka di ${t.dibuka} HP.` }),
        el('div', { className: 'baris' },
          el('button', { type: 'button', className: 'utama', textContent: 'Izinkan', onclick: () => putuskan(x, true) }), el('button', { type: 'button', className: 'garis', textContent: 'Tolak', onclick: () => putuskan(x, false) })));
    }));
  }
  const putuskan = (x, boleh) => nanti(boleh ? 'izinkan' : 'tolak', { id: x.id }, (d) => { d.izin = d.izin.filter((y) => y.id !== x.id); if (boleh) cari(d, x.tamu).dibuka += 1; },
    boleh ? `${x.siapa} sekarang bisa membuka undangan.` : `${x.siapa} tidak diizinkan.`);

  // ---------- rincian satu tamu ----------
  const dlg = $('#rinci');
  function gambarBatas() { $('#r-batas').textContent = batas; $('#r-kurang').disabled = batas <= (data.mode === 'kunci' ? Math.min(HP_MAKS, Math.max(1, dipilih.dibuka)) : 1); $('#r-lebih').disabled = batas >= HP_MAKS;
    $('#r-orang').textContent = orang; $('#o-kurang').disabled = orang <= Math.max(1, dipilih.datang || 0); $('#o-lebih').disabled = orang >= ORANG_MAKS; }
  function buka(t) {
    dipilih = t; batas = t.batas; orang = t.orang || 10; // tanpa batas orang = 10, sama dengan undangannya
    $('#r-nama').value = t.nama; $('#r-hp').value = t.hp ? `0${t.hp.replace(/^62/, '')}` : ''; $('#r-salah').textContent = '';
    document.querySelectorAll('[name=r-grup]').forEach((r) => { r.checked = r.value === t.acara; });
    $('#r-batas-label').textContent = data.mode === 'kunci' ? 'Boleh dibuka di berapa HP' : 'Beri tanda kalau lebih dari berapa HP';
    $('#r-dibuka').textContent = t.dibuka ? `Sudah dibuka di ${t.dibuka} HP.` : 'Belum dibuka.'; $('#r-reset').disabled = !t.dibuka;
    $('#r-lihat').href = `${link(t)}&lihat=1`; $('#r-lihat').hidden = data.mode === 'kunci'; // di mode Kunci, melihat = memakai jatah HP tamu
    $('#r-simpan').hidden = $('#r-hapus').hidden = data.tutup; $('#r-ganti').textContent = 'Ganti link'; delete $('#r-ganti').dataset.yakin;
    gambarBatas(); dlg.showModal();
  }
  $('#r-kurang').onclick = () => { batas -= 1; gambarBatas(); };
  $('#r-lebih').onclick = () => { batas += 1; gambarBatas(); };
  $('#o-kurang').onclick = () => { orang -= 1; gambarBatas(); };
  $('#o-lebih').onclick = () => { orang += 1; gambarBatas(); };
  $('#r-tutup').onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  // Tombol yang menunggu jawaban server: dikunci selama berjalan, jadi ketuk dua kali tetap satu kiriman
  async function sibuk(b, teks, kerja) {
    if (b.disabled) return; const asal = b.textContent; b.disabled = true; b.textContent = teks;
    try { await kerja(); } finally { b.disabled = false; if (b.textContent === teks) b.textContent = asal; }
  }
  $('#form-rinci').onsubmit = (e) => {
    e.preventDefault(); if (data.tutup) return;
    const s = $('#r-salah'), t = dipilih, nama = rapi($('#r-nama').value), tulis = $('#r-hp').value.trim(), hp = nomor(tulis); s.textContent = '';
    if (nama.length < 2) { s.textContent = 'Nama tamu masih kosong.'; $('#r-nama').focus(); return; }
    if (tulis && !hp) { s.textContent = 'Nomor WhatsApp belum benar. Contoh: 0812 3456 7890.'; $('#r-hp').focus(); return; }
    if (data.tamu.some((x) => x.id !== t.id && x.nama.toLowerCase() === nama.toLowerCase())) { s.textContent = `${nama} sudah ada di daftar.`; return; }
    const pilih = $('[name=r-grup]:checked')?.value;
    sibuk($('#r-simpan'), 'Menyimpan…', async () => {
      try { await kirimServer('ubah', { id: t.id, nama, hp, batas, orang, ...(pilih ? { acara: pilih } : {}) }); dlg.close(); gambar(); kabar(`${nama} tersimpan.`); } catch (er) { if (!er.pin) s.textContent = er.message; }
    });
  };
  $('#r-salin').onclick = async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(isiPesan(dipilih)); b.textContent = 'Tersalin'; } catch { b.textContent = 'Belum bisa menyalin'; }
    setTimeout(() => { b.textContent = 'Salin pesan'; }, 1800);
  };
  $('#r-reset').onclick = () => { const { id, nama } = dipilih; dlg.close(); nanti('ganti_hp', { id }, (d) => { cari(d, id).dibuka = 0; tanpaIzin(d, id); }, `HP lama ${nama} dikeluarkan.`); };
  $('#r-hapus').onclick = () => { const { id, nama } = dipilih; dlg.close(); nanti('hapus', { id }, (d) => { d.tamu = d.tamu.filter((t) => t.id !== id); tanpaIzin(d, id); }, `${nama} dihapus.`); };
  // Link baru dibuat server dan langsung perlu dikirim, jadi tidak ada Urungkan: ditanya sekali lagi di tombolnya
  $('#r-ganti').onclick = (e) => {
    const b = e.currentTarget, { id, nama } = dipilih;
    if (!b.dataset.yakin) { b.dataset.yakin = 1; b.textContent = 'Ya, matikan link lama'; return; }
    sibuk(b, 'Mengganti…', async () => { try { await kirimServer('ganti_link', { id }); dlg.close(); gambar(); kabar(`Link lama ${nama} sudah mati. Kirim yang baru.`); } catch (er) { if (!er.pin) $('#r-salah').textContent = er.message; } });
  };

  // ---------- tambah ----------
  const baris = () => $('#nama').value.split('\n').map(pisah).filter((x) => x.nama || x.hp);
  const tulisanTombol = () => { const n = baris().length; return n > 1 ? `Masukkan ${n} tamu` : 'Masukkan ke daftar'; };
  $('#nama').oninput = () => { $('#tombol-tambah').textContent = tulisanTombol(); $('#nama-salah').textContent = ''; draf.tulis($('#nama').value); };
  $('#form-tambah').onsubmit = (e) => {
    e.preventDefault();
    const semua = baris(), salah = $('#nama-salah'), terlalu = semua.find((x) => x.nama.length > 60), tanpa = semua.find((x) => x.nama.length < 2);
    if (!semua.length) { salah.textContent = 'Tulis dulu nama tamunya.'; $('#nama').focus(); return; }
    if (tanpa) { salah.textContent = `Tulis nama untuk ${tanpa.hp || `"${tanpa.nama}"`}.`; return; }
    if (terlalu) { salah.textContent = `Nama ini terlalu panjang (maksimal 60 huruf): ${terlalu.nama.slice(0, 40)}…`; return; }
    const ada = new Set(data.tamu.map((t) => t.nama.toLowerCase())), baru = semua.filter((x) => !ada.has(x.nama.toLowerCase()) && ada.add(x.nama.toLowerCase())), dobel = semua.length - baru.length;
    if (!baru.length) { salah.textContent = 'Nama itu sudah ada di daftar.'; return; }
    const pilih = terbagi() ? $('[name=grup]:checked').value : 'keduanya', dulu = new Set(data.tamu.map((t) => t.id));
    sibuk($('#tombol-tambah'), 'Memasukkan…', async () => {
      try { for (let i = 0; i < baru.length; i += 300) { const d = await kirimServer('tambah', { acara: pilih, tamu: baru.slice(i, i + 300) }); data = d; } } // server melewati nama yang sudah masuk, jadi aman diulang
      catch (er) { gambar(); if (!er.pin) salah.textContent = `${er.message} Tulisan kalian masih ada di sini.`; return; }
      const isi = data.tamu.filter((t) => !dulu.has(t.id)); isi.forEach((t) => baruMasuk.add(t.id));
      $('#nama').value = ''; $('#nama').oninput(); saring = 'semua'; $('#cari').value = ''; gambar();
      kabar(`${isi.length} tamu masuk.${dobel ? ` ${dobel} nama dobel dilewati.` : ''}`, isi.length > 10 ? null : async () => {
        const ids = new Set(isi.map((t) => t.id)); $('#nama').value = semua.map((x) => `${x.nama} ${x.hp}`.trim()).join('\n'); $('#nama').oninput();
        await Promise.all([...ids].map((id) => langsung('hapus', { id }, (d) => { d.tamu = d.tamu.filter((t) => !ids.has(t.id)); }))); gambar();
      });
      $('#daftar-judul').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    });
  };
  $('#cari').oninput = gambar;

  // ---------- pesan & mode ----------
  let ubahan = {}, jamPesan;
  async function simpanPesan() { clearTimeout(jamPesan); if (!Object.keys(ubahan).length) return; const x = ubahan; ubahan = {}; if (await langsung('pesan', x, (d) => Object.assign(d, x))) kabar('Pesan tersimpan.'); else ubahan = { ...x, ...ubahan }; }
  for (const id of ['pesan', 'pengingat']) $(`#${id}`).oninput = (e) => {
    const v = e.target.value, ada = v.includes('{link}');
    $(`#${id}-salah`).textContent = ada ? '' : 'Tulis {link} di dalam pesan supaya tamu menerima undangannya. Perubahan belum dipakai.';
    if (!ada) return;
    if (id === 'pesan') pesan = v; else pengingat = v;
    ubahan[id] = v; gambar(); clearTimeout(jamPesan); jamPesan = setTimeout(simpanPesan, 1500);
  };
  document.querySelectorAll('[name=mode]').forEach((r) => { r.onchange = () => { const mode = r.value, p = langsung('mode', { mode }, (d) => { d.mode = mode; }); gambar(); return p; }; });

  // ---------- PIN ----------
  const TOLAK = { link: 'Link ini salah atau sudah diganti. Minta link baru ke Atelier Dua Kenari.', belum: 'PIN untuk halaman ini belum dibuat. Hubungi Atelier Dua Kenari.', pin: 'PIN belum cocok.' };
  const tolak = (d) => (d.alasan === 'terkunci' ? `Terlalu banyak PIN salah. Coba lagi ${new Date(d.sampai).toLocaleString('id-ID', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}, atau hubungi kami.` : d.alasan === 'pin' && d.sisa != null ? `PIN belum cocok. Sisa ${d.sisa} kali coba.` : TOLAK[d.alasan] || TOLAK.link);
  function keluar(d) { data = null; tunda = null; pin = ''; ingatPin.tulis(''); if (dlg.open) dlg.close(); $('#kabar').classList.remove('ada'); $('#layar-tamu').hidden = true; $('#layar-pin').hidden = false; $('#pin').value = ''; $('#pin-salah').textContent = tolak(d); scrollTo(0, 0); }
  function gambarTanggal() {
    const beda = JSON.stringify(hari('akad')) !== JSON.stringify(hari('resepsi')), h = hari('keduanya');
    $('#acara').textContent = !h.length ? '' : beda && acara('akad').length && acara('resepsi').length ? `Akad ${hari('akad').map(pendek).join(', ')} · Resepsi ${hari('resepsi').map(pendek).join(', ')}` : h.map(panjang).join(' · ');
    document.querySelectorAll('[data-tgl]').forEach((x) => { const y = hari(x.dataset.tgl); x.textContent = y.length > 1 ? `${y.length === 2 ? 'dua' : y.length} hari` : y.map(pendek).join(''); });
  }
  async function masuk(v) {
    const s = $('#pin-salah'); s.textContent = '';
    await sibuk($('#form-pin button'), 'Membuka…', async () => {
      let d; try { d = await rpc('catin_data', { p_token: token, p_pin: v }); } catch (er) { s.textContent = er.message; return; }
      if (!d.ok) { keluar(d); $('#pin').focus(); return; }
      pin = v; data = d; terakhir = Date.now(); ingatPin.tulis(v);
      const pasangan = (d.names || []).join(' & ') || 'kami';
      pesan = d.pesan || `Kepada Yth. {nama},\n\nDengan penuh syukur, kami mengundang kalian ke pernikahan ${pasangan}: {jadwal}.\n\nUndangan pribadi kalian:\n{link}\n\nTerima kasih, kami tunggu kehadirannya.`;
      pengingat = d.pengingat || `Halo {nama}, kami menunggu kabar dari kalian untuk {jadwal}.\n\nKalian bisa mengabari hadir atau tidak lewat undangan ini:\n{link}\n\nTerima kasih, ${pasangan}.`;
      $('#pesan').value = pesan; $('#pengingat').value = pengingat; $('#pasangan').textContent = pasangan;
      if (!$('#nama').value && draf.baca()) { $('#nama').value = draf.baca(); $('#nama').oninput(); }
      gambarTanggal(); $('#layar-pin').hidden = true; $('#layar-tamu').hidden = false; scrollTo(0, 0); gambar();
    });
  }
  $('#form-pin').onsubmit = (e) => { e.preventDefault(); const v = $('#pin').value; if (!/^\d{4}$/.test(v)) { $('#pin-salah').textContent = 'PIN terdiri dari empat angka.'; return; } masuk(v); };

  if (contoh) {
    data = contoh.awal; $('#pasangan').textContent = data.names.join(' & '); gambarTanggal(); data = null;
    contoh.mulai({ el, segar, lunasi, kabar });
  } else if (!/^[0-9a-f]{36}$/.test(token)) DK_GAGAL($('#layar-pin'), { judul: 'Buku tamunya belum terbuka', ket: 'Link kalian terpotong di tengah jalan. Buka lagi dari pesan kami, daftar tamunya tetap aman.', wa: 'Halo Atelier Dua Kenari, link daftar tamu kami belum lengkap. Boleh dikirim ulang?' });
  else {
    const p = $('#ke-tagihan'); p.hidden = false; p.firstElementChild.href = `../../pesanan/#t=${token}`;
    if (/^\d{4}$/.test(ingatPin.baca())) masuk(ingatPin.baca()); // kembali dari WhatsApp: HP kadang memuat ulang halaman
  }
})();
