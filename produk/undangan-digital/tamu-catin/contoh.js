// Pratinjau tanpa database: meniru catin_data / catin_ubah (supabase/catin.sql) di memori, plus satu "HP tamu" untuk diperagakan.
// Dipakai hanya kalau halaman dibuka tanpa config.js atau dengan ?contoh. PIN contoh: 2709.
window.DK_CONTOH = (() => {
  const $ = (s) => document.querySelector(s);
  const SITUS = 'https://kenari.dkandco.id/produk/undangan-digital/u/s/serambi-malam.html?e=contoh-serambi-malam', LINK_HP = 'k7x2';
  const PIN = '2709', AKAD = { title: 'Akad Nikah', start: '2027-09-17T08:00' }, RESEPSI = { title: 'Resepsi', start: '2027-09-19T10:00' };
  const d = { ok: true, slug: 'contoh-serambi-malam', style: 'serambi-malam', names: ['Aisyah', 'Fahri'], mode: 'pantau', tutup: false, pesan: null, pengingat: null, jadwal: { akad: [AKAD], resepsi: [RESEPSI], keduanya: [AKAD, RESEPSI] },
    tamu: [
      { id: '1', nama: 'Ibu Ratna & Keluarga', acara: 'keduanya', hp: '6281200000001', dibuka: 2, terkirim: '1', kode: LINK_HP },
      { id: '2', nama: 'Dimas & Pasangan', acara: 'resepsi', dibuka: 5, terkirim: '1', hadir: true, datang: 2, kode: 'd4mz' },
      { id: '3', nama: 'Bapak Rudi sekeluarga', acara: 'keduanya', batas: 4, orang: 5, terkirim: '1' },
      { id: '4', nama: 'Tante Lia', acara: 'akad' },
      { id: '5', nama: 'Teman kantor Fahri', acara: 'resepsi' },
    ].map((t) => ({ hp: null, batas: 2, orang: 2, dibuka: 0, terkirim: null, link_baru: false, diingatkan: null, hadir: null, datang: null, kode: '', ...t })),
    izin: [{ id: 'a', tamu: '2', siapa: 'Sari' }] };
  let urut = 100, salah = 0, hp = null; // hp: status HP peraga (null | masuk | menunggu | ditolak | dikeluarkan), seperti tamu_hp.status
  const cari = (id) => d.tamu.find((t) => t.id === id);
  const AKSI = {
    tambah: (i) => d.tamu.unshift(...i.tamu.map((x) => ({ ...x, id: String(++urut), acara: i.acara, batas: 2, orang: 2, dibuka: 0, terkirim: null, link_baru: false, diingatkan: null, hadir: null, datang: null, kode: '' }))),
    ubah: (i) => Object.assign(cari(i.id), i),
    hapus: (i) => { d.tamu = d.tamu.filter((t) => t.id !== i.id); d.izin = d.izin.filter((x) => x.tamu !== i.id); },
    terkirim: (i) => Object.assign(cari(i.id), { terkirim: i.batal ? null : '1', link_baru: false }),
    ingatkan: (i) => { cari(i.id).diingatkan = i.batal ? null : '1'; },
    ganti_hp: (i) => { cari(i.id).dibuka = 0; d.izin = d.izin.filter((x) => x.tamu !== i.id); if (i.id === '1' && hp) hp = 'dikeluarkan'; },
    ganti_link: (i) => { Object.assign(cari(i.id), { dibuka: 0, link_baru: true, kode: '' }); d.izin = d.izin.filter((x) => x.tamu !== i.id); },
    izinkan: (i) => putus(i.id, true), tolak: (i) => putus(i.id, false),
    mode: (i) => { d.mode = i.mode; }, pesan: (i) => Object.assign(d, i),
  };
  function putus(id, boleh) {
    const x = d.izin.find((y) => y.id === id); d.izin = d.izin.filter((y) => y !== x);
    if (boleh) cari(x.tamu).dibuka += 1; if (x.peraga) hp = boleh ? 'masuk' : 'ditolak';
  }
  async function panggil(fn, { p_pin, p_aksi, p_isi }) {
    if (salah >= 5) return { ok: false, alasan: 'terkunci', sampai: new Date(Date.now() + 9e5).toISOString() };
    if (p_pin !== PIN) { salah += 1; return salah >= 5 ? panggil(fn, {}) : { ok: false, alasan: 'pin', sisa: 5 - salah }; }
    if (p_aksi === 'terkirim' || p_aksi === 'ingatkan') await new Promise((r) => setTimeout(r, 320)); // seperti server: tautan WhatsApp keburu terbuka
    if (fn === 'catin_ubah') AKSI[p_aksi](p_isi);
    return structuredClone(d);
  }

  function mulai({ el, segar, lunasi, kabar }) {
    const pasangan = d.names.join(' & ');
    document.querySelector('.peraga').hidden = false; $('#pin-contoh').hidden = false;
    function gambarHp() {
      const t = cari('1'), w = $('#pintu-isi'), judul = (j, p) => [el('h1', { textContent: j }), el('p', { textContent: p })];
      if (!t || t.kode !== LINK_HP) return w.replaceChildren(...judul('Link ini sudah tidak berlaku', `Minta link baru ke ${pasangan}.`));
      if (d.mode === 'pantau' || hp === 'masuk' || (hp === null && t.dibuka < t.batas)) {
        const izinkan = d.mode === 'kunci' && hp === 'masuk';
        return w.replaceChildren(...judul(izinkan ? 'Silakan masuk' : `Undangan untuk ${t.nama}`, izinkan ? `${pasangan} sudah mengizinkan HP ini.` : `Pernikahan ${pasangan}`),
          el('a', { className: 'utama', href: link(t), target: '_blank', rel: 'noopener', textContent: 'Buka undangan', onclick: () => {
            if (hp === 'masuk') return; hp = 'masuk'; t.dibuka += 1; segar(); kabar('HP ini baru dihitung sekarang. Lihat di Layar catin.');
          } }));
      }
      if (hp === 'menunggu') return w.replaceChildren(...judul('Permintaan terkirim', `Tunggu izin dari ${pasangan}. Setelah diizinkan, buka lagi link yang sama.`));
      if (hp === 'ditolak') return w.replaceChildren(...judul('Belum bisa dibuka', `Undangan ini khusus untuk ${t.nama}. Hubungi ${pasangan} kalau kalian juga diundang.`));
      const isian = el('input', { id: 'siapa', maxLength: 60, autocomplete: 'name' }), pesan = el('p', { className: 'salah' }); pesan.setAttribute('role', 'alert');
      const form = el('form', { noValidate: true, onsubmit: (e) => {
        e.preventDefault(); const siapa = isian.value.trim();
        if (siapa.length < 2) { pesan.textContent = 'Tulis nama kalian dulu.'; isian.focus(); return; }
        d.izin.unshift({ id: String(++urut), tamu: '1', siapa, peraga: true }); hp = 'menunggu'; segar(); gambarHp(); kabar('Sekarang lihat permintaannya di Layar catin.');
      } }, el('label', { htmlFor: 'siapa', textContent: 'Nama kalian' }), isian, pesan, el('button', { className: 'utama', textContent: 'Minta izin membuka' }));
      w.replaceChildren(...judul('Minta izin membuka', `${t.dibuka ? `Link ini sudah dibuka di ${t.dibuka} HP.` : 'HP ini belum terdaftar.'} Kalau ini HP kalian, tulis nama supaya ${pasangan} bisa mengizinkan.`), form);
    }
    document.querySelectorAll('[data-sisi]').forEach((b) => { b.onclick = async () => {
      await lunasi(); gambarHp();
      document.querySelectorAll('[data-sisi]').forEach((x) => x.setAttribute('aria-pressed', x === b));
      $('#kabar').classList.remove('ada'); $('#sisi-catin').hidden = b.dataset.sisi !== 'catin'; $('#sisi-tamu').hidden = b.dataset.sisi !== 'tamu'; scrollTo(0, 0);
    }; });
    $('#beda').onclick = (e) => {
      const beda = e.currentTarget.getAttribute('aria-pressed') !== 'true', akad = beda ? AKAD : { ...AKAD, start: '2027-09-19T08:00' };
      d.jadwal = { akad: [akad], resepsi: [RESEPSI], keduanya: [akad, RESEPSI] }; e.currentTarget.setAttribute('aria-pressed', beda); segar();
    };
  }
  const link = (t) => `${SITUS}&${t.kode ? `u=${t.kode}` : `kepada=${encodeURIComponent(t.nama)}`}`;
  return { panggil, mulai, link, awal: d };
})();
