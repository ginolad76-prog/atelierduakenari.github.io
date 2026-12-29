// Kuis Pengantin · layar TV (?e=<slug>). Bisa dibuka sendiri, atau tampil otomatis di atas TV Digicam saat kuis dibuka kru.
// Clicker presentasi di laptop TV ikut memajukan kuis bila laptop ini pernah masuk halaman kru (kode tersimpan).
(() => {
  'use strict';
  const K = window.KUIS, { el, BENTUK } = K, $ = (s) => document.querySelector(s);
  const KELILING = 276.5; // 2πr, r = 44
  let st = null, kunciTampil = '', gagal = 0;

  function layar(id) { for (const l of document.querySelectorAll('.layar')) l.classList.toggle('on', l.id === id); }
  function pesan(j, isi) { $('#pesan-judul').textContent = j; $('#pesan-isi').textContent = isi || ''; layar('l-pesan'); }

  function tampil() {
    if (!st) return pesan('Kuis tidak ditemukan', 'Periksa alamat layar kuis dari dasbor pemilik.');
    $('#peserta').textContent = st.peserta.toLocaleString('id-ID');
    const kunci = [st.tahap, st.soal_ke, st.tahap === 'kunci' ? JSON.stringify(st.papan) : '', (st.juara || []).length].join('|');
    if (st.dijawab != null) $('#dijawab').textContent = `${st.dijawab} sudah menjawab`;
    if (kunci === kunciTampil) return;
    kunciTampil = kunci;
    if (st.tahap === 'tutup') return pesan('Kuis belum dibuka', 'Kru membuka kuis dari HP kru.');
    if (st.tahap === 'selesai') return pesan('Terima kasih sudah ikut kuis!', 'Foto-foto dari kamera tamu kembali tampil sebentar lagi.');
    if (st.tahap === 'tunggu') return layar('l-tunggu');
    if (st.tahap === 'juara') {
      const j = st.juara || [];
      $('#podium').replaceChildren(...j.slice(0, 3).map((x, i) => el('div', { class: `j${i + 1}` }, el('span', { class: 'nama' }, x.nama),
        el('span', { class: 'kecil' }, `${x.skor.toLocaleString('id-ID')} poin`), el('span', { class: 'tiang' }, String(i + 1)))));
      return layar('l-juara');
    }
    // soal / kunci
    const s = st.soal, n = s.pilihan.length, buka = st.tahap === 'kunci';
    $('#nomor').textContent = `Soal ${st.soal_ke} dari ${st.total}`;
    $('#teks-soal').textContent = s.teks;
    $('#kotak').className = `kotak n${n}`;
    $('#kotak').replaceChildren(...s.pilihan.map((t, i) => el('div', { class: `k ${BENTUK[i].kelas}${buka && i === st.benar ? ' benar' : ''}` },
      el('span', { class: 'ikon', 'aria-hidden': 'true' }, BENTUK[i].ikon), el('span', { class: 'isi' }, t),
      buka && el('span', { class: 'hit' }, String(st.hitung?.[i] ?? 0)))));
    $('#l-soal').classList.toggle('kunci', buka);
    $('#cincin').hidden = buka;
    $('#papan').replaceChildren(...(st.papan || []).map((p) => el('li', {}, el('span', { class: 'nm' }, p.nama), el('span', { class: 'sk' }, p.skor.toLocaleString('id-ID')))));
    layar('l-soal');
    detak();
  }

  function detak() {
    if (st?.tahap !== 'soal') return;
    const w = K.waktu(st), l = $('#l-soal');
    l.classList.toggle('menunggu', w.baca > 0);
    const sisa = Math.max(0, w.sisa), bagian = w.baca > 0 ? 1 : Math.min(1, sisa / st.jawab);
    $('#detik').textContent = w.baca > 0 ? '' : String(Math.ceil(sisa));
    $('#sisa').setAttribute('stroke-dashoffset', String(KELILING * (1 - bagian)));
  }
  setInterval(detak, 250);

  async function muat() {
    try { st = await K.rpc('kuis_status', {}); if (st && window.DK_SITUS?.tutup('kuis-pengantin')) st.tahap = 'tutup'; gagal = 0; $('#status').textContent = ''; }
    catch (e) { gagal++; $('#status').textContent = e.jaringan ? 'Sinyal lemah. Mencoba menyambung lagi…' : e.message; if (!st) return; }
    tampil();
  }

  // Clicker / keyboard di laptop TV → maju (hanya bila kode kru tersimpan di laptop ini). Dipanggil juga oleh TV Digicam.
  let sibuk = false;
  window.kuisMaju = async () => {
    const k = K.lokal.baca(`kuis-kunci:${K.slug}`, '');
    if (!k || !st || sibuk) return;
    sibuk = true;
    try { st = await K.rpc('kuis_maju', { p_kunci: k, p_dari: `${st.tahap}:${st.soal_ke}` }); tampil(); }
    catch (e) { $('#status').textContent = e.message; }
    sibuk = false;
  };
  document.addEventListener('keydown', (e) => { if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(e.key)) { e.preventDefault(); window.kuisMaju(); } });
  let diam; document.addEventListener('mousemove', () => { document.body.classList.add('mouse'); clearTimeout(diam); diam = setTimeout(() => document.body.classList.remove('mouse'), 2500); });

  (async () => {
    const ev = await K.acara();
    if (ev) {
      window.DK_TEMA?.terapkan({ motif: ev.style, ...(ev.theme || {}) });
      $('#nama-acara').textContent = `Kuis ${K.nama(ev)}`;
    }
    // QR ke HP tamu. Tanpa pustaka QR (CDN gagal) alamat pendek ditulis sebagai teks.
    const ikut = new URL('../', location.href); ikut.search = new URLSearchParams({ e: K.slug }).toString();
    if (window.qrcode) { const qr = window.qrcode(0, 'M'); qr.addData(ikut.href); qr.make(); $('#qr').innerHTML = window.QR_BENDA.silang((r, k) => qr.isDark(r, k), qr.getModuleCount(), { label: 'Kode QR', acara: ev || {} }); }
    else $('#qr').replaceChildren(el('p', { style: 'font-size:3vh;margin:0;overflow-wrap:anywhere' }, ikut.href));
    await muat();
    const ulang = () => setTimeout(async () => { await muat(); ulang(); }, gagal ? Math.min(10000, 1000 * 2 ** gagal) : 1000);
    ulang();
  })();
})();
