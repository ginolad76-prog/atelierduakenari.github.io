// Dasbor #website: sakelar yang dipegang pemilik sendiri. Pengumuman, layanan, dan bagian halaman; lihat dulu, terbitkan, kembalikan.
// Penjaganya di server (supabase/sakelar.sql). Draf disimpan di HP ini saja, dan halaman website membacanya saat "Lihat dulu".
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const rpc = (f, isi = {}) => window.DK_DASBOR.api(`/rest/v1/rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const G = '../bersama/gambar/', W = '../../website/assets/';
  const LAYANAN = [['undangan-digital', 'Undangan Digital', `${G}jelas-surat.webp`], ['telepon-pesan-suara', 'Halo, Pengantin!', `${G}telepon.webp`], ['ipadbooth-acara', 'iPadBooth', `${G}booth.webp`], ['qr-digicam', 'QR Digicam', `${G}kamera.webp`], ['buku-tamu-digital', 'Buku Tamu Digital', `${G}buku.webp`]];
  const BAGIAN = [['undangan', 'Contoh undangan', `${W}img/tema-rumah-kenari.webp`], ['paket', 'Paket dan harga', `${W}rumah/meja2.webp`], ['cara', 'Cara kerja', `${G}jelas-santai.webp`], ['tanya', 'Tanya jawab', `${G}jelas-sapa.webp`]];
  const TUTUP = [['telepon-pesan-suara', 'Halo, Pengantin!', `${G}telepon.webp`], ['qr-digicam', 'QR Digicam', `${G}kamera.webp`], ['kuis-pengantin', 'Kuis Pengantin', `${G}jelas-kuis.webp`], ['layar-acara', 'Layar Acara', `${G}jelas-tv.webp`]];
  const JENIS = [['kabar', 'Kabar', 'surat'], ['libur', 'Libur', 'kalender'], ['gangguan', 'Gangguan', 'waktu']];
  const DRAF = 'dk-situs-draf', NAMA = Object.fromEntries([...LAYANAN, ...BAGIAN, ...TUTUP]);
  const baca = () => { try { return JSON.parse(localStorage.getItem(DRAF)); } catch { return null; } };
  const buang = () => { try { localStorage.removeItem(DRAF); } catch {} };
  const lokal = (iso) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Asia/Makassar' }).slice(0, 16).replace(' ', 'T'); // untuk datetime-local, jam Samarinda
  const kapan = (iso) => new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  let versi = 0, isi, tayang = '', riwayat = [], sudahTutup = [];
  // Bentuk tetap untuk layar ini. Pengumuman yang sudah lewat waktunya dianggap mati, supaya sakelar lain tetap bisa diterbitkan.
  function rapi(x = {}) {
    const g = x.pengumuman || {}, hidup = !!g.nyala && Date.parse(g.sampai) > Date.now();
    return { pengumuman: { nyala: hidup, judul: g.judul || '', isi: g.isi || '', jenis: g.jenis || 'kabar', tempat: g.tempat || ['website'], sampai: Date.parse(g.sampai) > Date.now() ? g.sampai : `${lokal(Date.now() + 2 * 864e5).slice(0, 10)}T23:59:00+08:00` },
      layanan: x.layanan || [], bagian: x.bagian || [], tutup: x.tutup || [] };
  }
  const inti = (x) => JSON.stringify(x.pengumuman.nyala || x.pengumuman.judul || x.pengumuman.isi ? x : { ...x, pengumuman: 0 }); // tanggal bawaan yang bergeser bukan ubahan

  async function muat(kabar = '') {
    const w = $('#website-isi');
    if (!w.children.length) w.append(el('p', { className: 'catatan', textContent: 'Memuat sakelar…' }));
    try { riwayat = await rpc('sakelar_riwayat'); }
    catch (e) {
      const belum = /could not find|does not exist/i.test(e.message);
      w.replaceChildren(el('div', { className: 'kartu' }, el('p', { textContent: belum ? 'Sakelar ini belum dipasang di server. Website tetap tampil seperti biasa.' : `Sakelar belum bisa dimuat: ${e.message}` }), belum ? '' : el('button', { type: 'button', className: 'tombol', textContent: 'Coba lagi', onclick: () => muat() })));
      return;
    }
    versi = riwayat[0]?.versi || 0;
    const dasar = rapi(riwayat[0]?.isi), d = baca();
    tayang = inti(dasar); isi = dasar; sudahTutup = dasar.tutup;
    if (d?.isi && d.dari === versi) isi = rapi(d.isi);
    else if (d) { buang(); kabar ||= 'Website sudah diubah dari HP lain, jadi draf lama di HP ini tidak dipakai.'; }
    gambar(kabar);
  }

  function berubah() {
    const beda = inti(isi) !== tayang;
    try { beda ? localStorage.setItem(DRAF, JSON.stringify({ dari: versi, isi })) : localStorage.removeItem(DRAF); } catch {}
    $('#website-form').classList.toggle('berubah', beda);
    $('#website-terbit').disabled = !beda;
    $('#website-kabar').textContent = beda ? 'Ada ubahan yang belum terbit.' : '';
    const p = isi.pengumuman; $('#papan-isi').hidden = !p.nyala;
    $('#papan-contoh').replaceChildren(window.DK_SITUS.papan({ ...p, judul: p.judul || 'Judul pengumuman' }));
    $('#paket-ingat').hidden = !isi.layanan.length || isi.bagian.includes('paket');
  }
  const sakelar = (nama, nyala, ubah, gambarnya = '') => {
    const c = el('input', { type: 'checkbox', checked: nyala }); c.setAttribute('role', 'switch');
    c.onchange = () => { ubah(c); berubah(); };
    return el('label', { className: 'sakelar' }, gambarnya && el('img', { src: gambarnya, width: 56, height: 56, alt: '', loading: 'lazy' }), el('span', { textContent: nama }), c);
  };
  const daftar = (kunci, baris) => el('div', { className: 'sakelar-daftar' }, baris.map(([id, nama, g]) => sakelar(nama, !isi[kunci].includes(id), (c) => {
    if (kunci === 'layanan' && !c.checked && isi.layanan.length === LAYANAN.length - 1) { c.checked = true; $('#layanan-galat').textContent = 'Sisakan minimal satu layanan yang tampil.'; return; }
    $('#layanan-galat').textContent = '';
    isi[kunci] = baris.map((b) => b[0]).filter((x) => x === id ? !c.checked : isi[kunci].includes(x));
  }, g)));

  function gambar(kabar) {
    const p = isi.pengumuman;
    const tulis = (k) => (e) => { p[k] = e.target.value; berubah(); };
    const tempat = (id, nama) => { const c = el('input', { type: 'checkbox', checked: p.tempat.includes(id) }); c.onchange = () => { p.tempat = ['website', 'tamu'].filter((x) => x === id ? c.checked : p.tempat.includes(x)); berubah(); }; return el('label', { className: 'centang' }, c, nama); };
    const hingga = el('input', { type: 'datetime-local', value: lokal(p.sampai), required: true });
    hingga.onchange = () => { p.sampai = hingga.value ? `${hingga.value}:00+08:00` : ''; berubah(); };
    const form = el('form', { id: 'website-form', noValidate: true, onsubmit: terbitkan },
      el('section', { className: 'kartu' }, el('h2', { textContent: 'Pengumuman' }),
        sakelar('Pasang pengumuman', p.nyala, (c) => { p.nyala = c.checked; }),
        el('div', { id: 'papan-isi' },
          el('div', { className: 'papan-jenis', role: 'radiogroup', ariaLabel: 'Jenis pengumuman' }, JENIS.map(([id, nama, g]) => { const r = el('input', { type: 'radio', name: 'jenis-papan', value: id, checked: p.jenis === id }); r.onchange = () => { p.jenis = id; berubah(); }; return el('label', {}, r, el('img', { src: `${G}jelas-${g}.webp`, width: 330, height: 390, alt: '' }), el('span', { textContent: nama })); })),
          el('label', {}, 'Judul', el('input', { id: 'papan-judul', value: p.judul, maxLength: 40, placeholder: 'Contoh: Kami libur 1 Januari', oninput: tulis('judul') })),
          el('label', {}, 'Isi (boleh kosong)', el('textarea', { value: p.isi, maxLength: 160, rows: 3, placeholder: 'Contoh: Pesan WhatsApp kami balas lagi tanggal 2.', oninput: tulis('isi') })),
          el('label', {}, 'Berhenti sendiri pada (jam Samarinda)', hingga),
          el('fieldset', { className: 'papan-tempat' }, el('legend', { textContent: 'Tampil di' }), tempat('website', 'Website'), tempat('tamu', 'Halaman tamu: QR Digicam dan Kuis')),
          el('p', { className: 'label', textContent: 'Yang dilihat pengunjung' }), el('div', { id: 'papan-contoh' }))),
      el('section', { id: 'kartu-tutup', className: 'kartu', ariaLabel: 'Dipakai di acara' }, el('h2', { textContent: 'Dipakai di acara' }), el('p', { className: 'catatan', textContent: 'Matikan kalau sedang bermasalah. Berhenti di semua acara, termasuk yang sedang berjalan. Rekaman dan foto yang belum terkirim tetap aman.' }), daftar('tutup', TUTUP)),
      el('section', { className: 'kartu', ariaLabel: 'Layanan di website' }, el('h2', { textContent: 'Layanan di website' }), el('p', { className: 'catatan', textContent: 'Matikan layanan yang sedang tidak bisa dipesan. Acara yang sudah berjalan tidak terganggu.' }),
        daftar('layanan', LAYANAN), el('p', { id: 'layanan-galat', className: 'catatan galat-kecil', role: 'alert' }),
        el('p', { id: 'paket-ingat', className: 'catatan', textContent: 'Isi paket masih menyebut layanan ini. Matikan juga "Paket dan harga" kalau perlu.' })),
      el('section', { className: 'kartu' }, el('h2', { textContent: 'Bagian halaman' }), el('p', { className: 'catatan', textContent: 'Pembuka, daftar layanan, dan kontak selalu tampil.' }), daftar('bagian', BAGIAN)),
      el('div', { className: 'bilah-simpan' }, el('p', { id: 'website-kabar', className: 'catatan', role: 'status' }),
        el('div', { className: 'tombol-baris' }, el('a', { id: 'website-lihat', className: 'tombol', href: '../../website/?lihat=draf', target: '_blank', textContent: 'Lihat dulu' }), el('button', { id: 'website-terbit', type: 'submit', className: 'tombol utama', textContent: 'Terbitkan' }))));
    $('#website-isi').replaceChildren(form, kotakRiwayat());
    berubah();
    if (kabar) $('#website-kabar').textContent = kabar;
  }

  async function terbitkan(e) {
    e.preventDefault();
    const b = $('#website-terbit'), k = $('#website-kabar'), p = isi.pengumuman;
    if (p.nyala && !p.judul.trim()) { k.textContent = 'Judul pengumuman belum diisi.'; $('#papan-judul').focus(); return; }
    const baru = isi.tutup.filter((x) => !sudahTutup.includes(x)).map((x) => NAMA[x]);
    if (baru.length && !confirm(`Tutup ${baru.join(', ')} sekarang? Semua acara yang sedang berjalan ikut berhenti memakainya.`)) return;
    b.disabled = true; k.textContent = 'Menerbitkan…';
    try { await rpc('sakelar_simpan', { p_isi: { ...isi, pengumuman: { ...p, judul: p.judul.trim(), isi: p.isi.trim() } }, p_dari: versi }); buang(); await muat('Sudah terbit. Pengunjung melihatnya saat membuka halaman.'); }
    catch (g) { b.disabled = false; k.textContent = `Belum terbit: ${g.message}`; }
  }

  const ringkas = (x) => {
    const g = x.pengumuman, s = [...(x.layanan || []), ...(x.bagian || [])].map((id) => NAMA[id]);
    return [g?.nyala && `Pengumuman: ${g.judul}`, x.tutup?.length && `Ditutup: ${x.tutup.map((id) => NAMA[id]).join(', ')}`, s.length && `Disembunyikan: ${s.join(', ')}`].filter(Boolean).join('. ') || 'Semua tampil, tanpa pengumuman';
  };
  function kotakRiwayat() {
    const kembali = (v, tanya) => async (e) => {
      if (!confirm(tanya)) return;
      e.target.disabled = true;
      try { await rpc('sakelar_kembalikan', { p_versi: v, p_dari: versi }); buang(); await muat('Sudah dikembalikan.'); }
      catch (g) { e.target.disabled = false; $('#website-kabar').textContent = `Belum dikembalikan: ${g.message}`; }
    };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Kembalikan' }),
      riwayat.length ? el('ol', { className: 'riwayat' }, riwayat.map((r, i) => el('li', {}, el('p', { className: 'riwayat-judul' }, el('b', { textContent: ringkas(r.isi) })), el('p', { className: 'meta', textContent: `${kapan(r.pada)}${i ? '' : ' · sedang tayang'}` }),
        i ? el('button', { type: 'button', className: 'tombol riwayat-kembali', textContent: 'Pakai yang ini', onclick: kembali(r.versi, `Pakai lagi pengaturan ${kapan(r.pada)}? Website langsung berubah.`) }) : ''))) : el('p', { className: 'catatan', textContent: 'Belum ada yang pernah diubah.' }),
      ringkas(riwayat[0]?.isi || {}) === ringkas({}) ? '' : el('button', { type: 'button', className: 'tombol', textContent: 'Buka dan tampilkan semua, tanpa pengumuman', onclick: kembali(0, 'Buka semua layanan, tampilkan semua bagian, dan copot pengumuman? Langsung berubah.') }));
  }
  window.DK_WEBSITE = { muat };
})();
