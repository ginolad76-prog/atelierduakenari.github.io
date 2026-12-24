// Halaman tamu untuk catin. PRATINJAU: semua data di bawah ini contoh dan hanya hidup di layar ini; belum ada yang tersambung ke database.
// Nanti DATA diganti fungsi server (link rahasia + PIN -> satu acara); batas HP dan PIN wajib diperiksa di server, bukan di sini.
(() => {
  const $ = (s) => document.querySelector(s);
  const el = (tag, attrs = {}, ...isi) => { const e = Object.assign(document.createElement(tag), attrs); e.append(...isi); return e; };
  const SITUS = 'https://kenari.dkandco.id/produk/undangan-digital/u/s/serambi-malam.html?e=contoh-serambi-malam';
  const ACARA = { pasangan: 'Aisyah & Fahri', akad: '2027-09-17', resepsi: '2027-09-19' };
  const tgl = (d, gaya) => new Date(`${d}T12:00:00+08:00`).toLocaleDateString('id-ID', { timeZone: 'Asia/Makassar', ...gaya });
  const panjang = (d) => tgl(d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), pendek = (d) => tgl(d, { weekday: 'short', day: 'numeric', month: 'short' });
  const beda = () => ACARA.akad !== ACARA.resepsi;
  const jadwal = (g) => g === 'akad' ? `akad nikah pada ${panjang(ACARA.akad)}` : g === 'teman' ? `resepsi pada ${panjang(ACARA.resepsi)}`
    : beda() ? `akad nikah pada ${panjang(ACARA.akad)} dan resepsi pada ${panjang(ACARA.resepsi)}` : `akad nikah dan resepsi pada ${panjang(ACARA.resepsi)}`;
  const HP_BAWAAN = 2, HP_MAKS = 10;
  const tamu = [
    { id: 1, nama: 'Ibu Ratna & Keluarga', grup: 'keluarga', hp: '6281200000001', batas: 2, dibuka: 2, status: 'dibuka', kode: 'k7x2' },
    { id: 2, nama: 'Dimas & Pasangan', grup: 'teman', hp: '', batas: 2, dibuka: 2, status: 'hadir', kode: 'd4mz' },
    { id: 3, nama: 'Bapak Rudi sekeluarga', grup: 'keluarga', hp: '', batas: 4, dibuka: 0, status: 'terkirim' },
    { id: 4, nama: 'Tante Lia', grup: 'akad', hp: '', batas: 2, dibuka: 0, status: 'baru' },
    { id: 5, nama: 'Teman kantor Fahri', grup: 'teman', hp: '', batas: 2, dibuka: 0, status: 'baru' },
  ];
  const izin = [{ id: 1, tamu: 2, siapa: 'Sari' }];
  let urut = 100, saring = 'semua', dipilih = null, batas = HP_BAWAAN, salahPin = 0, pintu = 'terkunci';
  let pesan = `Kepada Yth. {nama},\n\nDengan penuh syukur, kami mengundang kalian ke pernikahan ${ACARA.pasangan}: {jadwal}.\n\nUndangan pribadi kalian:\n{link}\n\nTerima kasih, kami tunggu kehadirannya.`;

  const STATUS = { baru: 'Belum dikirim', terkirim: 'Sudah dikirim', dibuka: 'Sudah dibuka', hadir: 'Akan hadir' };
  const GRUP = { akad: 'Akad saja', teman: 'Resepsi saja', keluarga: 'Akad + resepsi' };
  const SARING = [['semua', 'Semua', () => true], ['baru', 'Belum dikirim', (t) => t.status === 'baru'], ['dibuka', 'Sudah dibuka', (t) => t.dibuka > 0], ['hadir', 'Akan hadir', (t) => t.status === 'hadir']];
  const amplop = (s) => {
    const tutup = '<path class="amplop" d="M3 11h46v30H3z"/><path class="amplop" d="M3 11l23 17 23-17"/>';
    const buka = '<path class="amplop" d="M3 17L26 2l23 15v24H3z"/><path class="surat" d="M9 9h34v24H9z"/><path class="amplop" d="M3 17l23 14 23-14v24H3z"/>';
    const segel = '<circle class="segel" cx="26" cy="28" r="6"/>';
    return `<svg viewBox="0 0 52 44" aria-hidden="true">${{ baru: tutup, terkirim: tutup + segel, dibuka: buka, hadir: `${buka}<circle class="segel" cx="26" cy="31" r="8"/><path class="centang" d="M22 31l3 3 5-6"/>` }[s]}</svg>`;
  };

  const rapi = (s) => String(s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  const nomor = (s) => { let d = String(s).replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`; return /^62\d{8,13}$/.test(d) ? d : ''; };
  // "Bapak Rudi 0812 3456 7890" -> nama + nomor; angka pendek ("Meja 12") tetap bagian nama
  const pisah = (baris) => { const m = rapi(baris).match(/^(.*?)[\s,;:-]*((?:\+?62|0)8[\d\s-]{7,})$/); return m && nomor(m[2]) ? { nama: rapi(m[1]), hp: nomor(m[2]) } : { nama: rapi(baris), hp: '' }; };
  const link = (t) => `${SITUS}&${t.kode ? `u=${t.kode}` : `kepada=${encodeURIComponent(t.nama)}`}`;
  const isiPesan = (t) => pesan.replaceAll('{nama}', () => t.nama).replaceAll('{jadwal}', () => jadwal(t.grup)).replaceAll('{link}', () => link(t));

  let jam;
  function kabar(teks, urungkan) {
    const k = $('#kabar'), b = k.querySelector('button');
    k.querySelector('span').textContent = teks; b.hidden = !urungkan;
    b.onclick = () => { urungkan(); k.classList.remove('ada'); };
    k.classList.add('ada'); clearTimeout(jam); jam = setTimeout(() => k.classList.remove('ada'), urungkan ? 10000 : 4000);
  }

  function gambar() {
    const q = $('#cari').value.trim().toLowerCase(), cocok = SARING.find((s) => s[0] === saring)[2];
    const fokus = document.activeElement?.dataset?.saring;
    $('#saring').replaceChildren(...SARING.map(([id, label, f]) => {
      const b = el('button', { type: 'button', onclick: () => { saring = id; gambar(); } }, el('b', { textContent: tamu.filter(f).length }), label);
      b.dataset.saring = id; b.setAttribute('aria-pressed', id === saring); return b;
    }));
    if (fokus) $(`[data-saring="${fokus}"]`).focus();
    const tampil = tamu.filter((t) => cocok(t) && t.nama.toLowerCase().includes(q));
    $('#daftar').replaceChildren(...tampil.map((t) => {
      const li = el('li'); li.innerHTML = amplop(t.status);
      li.append(
        el('button', { type: 'button', className: 'nama', onclick: () => buka(t) }, el('b', { textContent: t.nama }), el('span', { className: 'kecil', textContent: t.status === 'dibuka' ? `Dibuka ${t.dibuka} dari ${t.batas} HP` : STATUS[t.status] }), el('span', { className: 'kecil' }, `${GRUP[t.grup]} · `, el('u', { textContent: 'Ubah' }))),
        el('a', { className: t.status === 'baru' ? 'utama' : 'garis', target: '_blank', rel: 'noopener', textContent: t.status === 'baru' ? 'Kirim WA' : 'Kirim lagi', ariaLabel: `Kirim undangan ke ${t.nama} lewat WhatsApp`,
          href: `https://wa.me/${t.hp}?text=${encodeURIComponent(isiPesan(t))}`,
          onclick: () => { if (t.status !== 'baru') return; setTimeout(() => { t.status = 'terkirim'; gambar(); kabar(`${t.nama} ditandai terkirim.`, () => { t.status = 'baru'; gambar(); }); }, 300); } }));
      return li;
    }));
    const k = $('#kosong'); k.hidden = tampil.length > 0;
    k.textContent = !tamu.length ? 'Belum ada tamu. Tulis nama pertama di atas.' : q ? 'Tidak ada nama yang cocok. Coba tulis sebagian namanya saja.' : 'Belum ada tamu di bagian ini.';
    $('#izin').hidden = !izin.length;
    $('#izin-daftar').replaceChildren(...izin.map((x) => {
      const t = tamu.find((y) => y.id === x.tamu);
      return el('li', {}, el('p', {}, el('b', { textContent: x.siapa }), ` ingin membuka undangan milik ${t.nama}.`), el('p', { className: 'kecil', textContent: `Link itu sudah dibuka di ${t.dibuka} HP.` }),
        el('div', { className: 'baris' },
          el('button', { type: 'button', className: 'utama', textContent: 'Izinkan', onclick: () => putuskan(x, true) }), el('button', { type: 'button', className: 'garis', textContent: 'Tolak', onclick: () => putuskan(x, false) })));
    }));
  }

  function putuskan(x, boleh) {
    const t = tamu.find((y) => y.id === x.tamu), i = izin.indexOf(x), dulu = { batas: t.batas, dibuka: t.dibuka, pintu };
    izin.splice(i, 1);
    if (boleh) { t.dibuka += 1; t.batas = Math.max(t.batas, t.dibuka); }
    if (x.peraga) pintu = boleh ? 'boleh' : 'ditolak';
    gambar(); gambarPintu();
    kabar(boleh ? `${x.siapa} sekarang bisa membuka undangan.` : `${x.siapa} tidak diizinkan.`, () => { izin.splice(i, 0, x); Object.assign(t, { batas: dulu.batas, dibuka: dulu.dibuka }); pintu = dulu.pintu; gambar(); gambarPintu(); });
  }

  // ---------- rincian satu tamu ----------
  const dlg = $('#rinci');
  function gambarBatas() { $('#r-batas').textContent = batas; $('#r-kurang').disabled = batas <= Math.max(1, dipilih.dibuka); $('#r-lebih').disabled = batas >= HP_MAKS; }
  function buka(t) {
    dipilih = t; batas = t.batas;
    $('#r-nama').value = t.nama; $('#r-hp').value = t.hp ? `0${t.hp.slice(2)}` : ''; $(`#rg-${t.grup}`).checked = true; $('#r-salah').textContent = '';
    $('#r-dibuka').textContent = t.dibuka ? `Sudah dibuka di ${t.dibuka} HP. HP berikutnya di atas batas harus minta izin.` : 'Belum dibuka. HP di atas batas ini harus minta izin.';
    $('#r-lihat').href = link(t); gambarBatas(); dlg.showModal();
  }
  $('#r-kurang').onclick = () => { batas -= 1; gambarBatas(); };
  $('#r-lebih').onclick = () => { batas += 1; gambarBatas(); };
  $('#r-tutup').onclick = () => dlg.close();
  dlg.onclick = (e) => { if (e.target === dlg) dlg.close(); };
  $('#form-rinci').onsubmit = (e) => {
    e.preventDefault();
    const nama = rapi($('#r-nama').value), tulis = $('#r-hp').value.trim(), hp = nomor(tulis);
    if (nama.length < 2) { $('#r-salah').textContent = 'Nama tamu masih kosong.'; $('#r-nama').focus(); return; }
    if (tulis && !hp) { $('#r-salah').textContent = 'Nomor WhatsApp belum benar. Contoh: 0812 3456 7890.'; $('#r-hp').focus(); return; }
    if (tamu.some((t) => t !== dipilih && t.nama.toLowerCase() === nama.toLowerCase())) { $('#r-salah').textContent = `${nama} sudah ada di daftar.`; return; }
    Object.assign(dipilih, { nama, hp, batas, grup: $('[name=r-grup]:checked').value });
    dlg.close(); gambar(); kabar(`${nama} tersimpan.`);
  };
  $('#r-salin').onclick = async (e) => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(isiPesan(dipilih)); b.textContent = 'Tersalin'; } catch { b.textContent = 'Belum bisa menyalin'; }
    setTimeout(() => { b.textContent = 'Salin pesan'; }, 1800);
  };
  $('#r-hapus').onclick = () => {
    const t = dipilih, i = tamu.indexOf(t), minta = izin.filter((x) => x.tamu === t.id);
    tamu.splice(i, 1); minta.forEach((x) => izin.splice(izin.indexOf(x), 1)); dlg.close(); gambar();
    kabar(`${t.nama} dihapus.`, () => { tamu.splice(i, 0, t); izin.push(...minta); gambar(); });
  };

  // ---------- tambah ----------
  const baris = () => $('#nama').value.split('\n').map(pisah).filter((x) => x.nama || x.hp);
  $('#nama').oninput = () => { const n = baris().length; $('#tombol-tambah').textContent = n > 1 ? `Masukkan ${n} tamu` : 'Masukkan ke daftar'; $('#nama-salah').textContent = ''; };
  $('#form-tambah').onsubmit = (e) => {
    e.preventDefault();
    const semua = baris(), salah = $('#nama-salah'), panjang = semua.find((x) => x.nama.length > 60), tanpa = semua.find((x) => x.nama.length < 2);
    if (!semua.length) { salah.textContent = 'Tulis dulu nama tamunya.'; $('#nama').focus(); return; }
    if (tanpa) { salah.textContent = `Tulis nama untuk ${tanpa.hp || `"${tanpa.nama}"`}.`; return; }
    if (panjang) { salah.textContent = `Nama ini terlalu panjang (maksimal 60 huruf): ${panjang.nama.slice(0, 40)}…`; return; }
    const ada = new Set(tamu.map((t) => t.nama.toLowerCase())), baru = semua.filter((x) => !ada.has(x.nama.toLowerCase()) && ada.add(x.nama.toLowerCase())), dobel = semua.length - baru.length;
    if (!baru.length) { salah.textContent = 'Nama itu sudah ada di daftar.'; return; }
    const isi = baru.map((x) => ({ ...x, id: ++urut, grup: $('[name=grup]:checked').value, batas: HP_BAWAAN, dibuka: 0, status: 'baru' }));
    tamu.unshift(...isi); $('#nama').value = ''; $('#nama').oninput(); saring = 'semua'; $('#cari').value = ''; gambar();
    kabar(`${baru.length} tamu masuk.${dobel ? ` ${dobel} nama dobel dilewati.` : ''}`, () => { isi.forEach((t) => tamu.splice(tamu.indexOf(t), 1)); $('#nama').value = semua.map((x) => `${x.nama} ${x.hp}`.trim()).join('\n'); $('#nama').oninput(); gambar(); });
    $('#daftar-judul').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
  };
  $('#cari').oninput = gambar;
  $('#pesan').value = pesan;
  $('#pesan').oninput = (e) => {
    const v = e.target.value, ada = v.includes('{link}');
    $('#pesan-salah').textContent = ada ? '' : 'Tulis {link} di dalam pesan supaya tamu menerima undangannya. Perubahan belum dipakai.';
    if (ada) { pesan = v; gambar(); }
  };

  // ---------- PIN ----------
  $('#form-pin').onsubmit = (e) => {
    e.preventDefault();
    const s = $('#pin-salah'), v = $('#pin').value;
    if (salahPin >= 5) { s.textContent = 'Sudah lima kali salah. Coba lagi 15 menit lagi, atau hubungi kami.'; return; }
    if (!/^\d{4}$/.test(v)) { s.textContent = 'PIN terdiri dari empat angka.'; return; }
    if (v !== '2709') { salahPin += 1; $('#pin').value = ''; $('#pin').focus(); s.textContent = salahPin >= 5 ? 'Sudah lima kali salah. Coba lagi 15 menit lagi, atau hubungi kami.' : `PIN belum cocok. Sisa ${5 - salahPin} kali coba.`; return; }
    $('#layar-pin').hidden = true; $('#layar-tamu').hidden = false; scrollTo(0, 0); gambar();
  };

  // ---------- sisi tamu: HP ketiga ----------
  function gambarPintu() {
    const t = tamu.find((x) => x.id === 1), w = $('#pintu-isi');
    if (!t) { w.replaceChildren(el('h1', { textContent: 'Link ini sudah tidak berlaku' }), el('p', { textContent: `Minta link baru ke ${ACARA.pasangan}.` })); return; }
    const judul = (j, p) => [el('h1', { textContent: j }), el('p', { textContent: p })];
    if (pintu === 'boleh') { w.replaceChildren(...judul('Silakan masuk', `${ACARA.pasangan} sudah mengizinkan HP ini.`), el('a', { className: 'utama', href: link(t), target: '_blank', rel: 'noopener', textContent: 'Buka undangan' })); return; }
    if (pintu === 'menunggu') { w.replaceChildren(...judul('Permintaan terkirim', `Tunggu izin dari ${ACARA.pasangan}. Setelah diizinkan, buka lagi link yang sama.`)); return; }
    if (pintu === 'ditolak') { w.replaceChildren(...judul('Belum bisa dibuka', `Undangan ini khusus untuk ${t.nama}. Hubungi ${ACARA.pasangan} kalau kalian juga diundang.`)); return; }
    const isian = el('input', { id: 'siapa', maxLength: 60, autocomplete: 'name' }), salah = el('p', { className: 'salah' }); salah.setAttribute('role', 'alert');
    const form = el('form', { noValidate: true, onsubmit: (e) => {
      e.preventDefault(); const siapa = rapi(isian.value);
      if (siapa.length < 2) { salah.textContent = 'Tulis nama kalian dulu.'; isian.focus(); return; }
      izin.unshift({ id: ++urut, tamu: t.id, siapa, peraga: true }); pintu = 'menunggu'; gambar(); gambarPintu();
      kabar('Sekarang lihat permintaannya di Layar catin.');
    } }, el('label', { htmlFor: 'siapa', textContent: 'Nama kalian' }), isian, salah, el('button', { className: 'utama', textContent: 'Minta izin membuka' }));
    w.replaceChildren(...judul(`Undangan untuk ${t.nama}`, `Link ini sudah dibuka di ${t.dibuka} HP. Kalau ini HP kalian yang lain, minta izin dulu ke ${ACARA.pasangan}.`), form);
  }
  document.querySelectorAll('[data-sisi]').forEach((b) => { b.onclick = () => {
    document.querySelectorAll('[data-sisi]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    $('#kabar').classList.remove('ada'); $('#sisi-catin').hidden = b.dataset.sisi !== 'catin'; $('#sisi-tamu').hidden = b.dataset.sisi !== 'tamu'; scrollTo(0, 0);
  }; });

  function gambarTanggal() {
    $('#acara').textContent = beda() ? `Akad ${pendek(ACARA.akad)} · Resepsi ${pendek(ACARA.resepsi)}` : panjang(ACARA.resepsi);
    const t = { akad: pendek(ACARA.akad), teman: pendek(ACARA.resepsi), keluarga: beda() ? 'dua hari' : pendek(ACARA.resepsi) };
    document.querySelectorAll('[data-tgl]').forEach((x) => { x.textContent = t[x.dataset.tgl]; });
  }
  $('#beda').onclick = () => { ACARA.akad = beda() ? ACARA.resepsi : '2027-09-17'; $('#beda').setAttribute('aria-pressed', beda()); gambarTanggal(); gambar(); };
  $('#pasangan').textContent = ACARA.pasangan; gambarTanggal();
  gambar(); gambarPintu();
})();
