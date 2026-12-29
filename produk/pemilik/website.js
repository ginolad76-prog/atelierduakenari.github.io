// Dasbor #website: yang dipegang pemilik sendiri. Isi website (nomor WA, harga, tulisan, gambar), pengumuman, layanan, dan bagian halaman; lihat dulu, terbitkan, kembalikan.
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

  // ---------- Isi website ----------
  // Kolom dan batasnya dari website/isian.json, isi bawaannya dibaca langsung dari website/index.html: tidak ada salinan yang bisa berbeda.
  const PAKET = [['keepsake', 'The Keepsake'], ['love-story', 'The Love Story'], ['heritage', 'The Heritage Collection']];
  const RUANG = [['Pembuka', ['beranda', 'pilih'], 'hp-taman'], ['Lima layanan', ['layanan', ...LAYANAN.map((l) => l[0])], 'ruang-hijau'], ['Contoh undangan', ['undangan'], 'ruang-damas'], ['Paket', ['paket'], 'ruang-krem'],
    ['Cara kerja', ['cara', 'langkah1', 'langkah2', 'langkah3', 'langkah4', 'langkah5'], 'hp-jalan'], ['Tanya jawab', ['tanya', ...Array.from({ length: 9 }, (_, i) => `tanya${i + 1}`)], 'ruang-pustaka'], ['Ajakan di bawah', ['kontak'], 'hp-malam']];
  const KONTAK = ['kontak.wa', 'kontak.instagram', 'kontak.jam', 'kontak.kota'];
  const JANGKAR = { undangan: 'undangan', pilih: 'pilih', paket: 'paket', kontak: 'kontak', beranda: 'beranda', cara: 'cara', langkah: 'cara', tanya: 'tanya', ...Object.fromEntries(PAKET.map(([id]) => [id, 'paket'])) };
  const rp = (n) => `Rp${n.toLocaleString('id-ID')}`, harga = ([a, b]) => (b > a ? `${rp(a)}–${rp(b)}` : rp(a));
  const nomor = (wa) => `0${wa.slice(2)}`.replace(/(\d{4})(?=\d)/g, '$1-');
  const urlGambar = (v) => (v.startsWith('_website/') ? `${window.DK_DASBOR.C.SUPABASE_URL}/storage/v1/object/public/undangan/${v}` : v);
  let KOLOM = null, BAWAAN = {}, salah = {}, segarkan = [], tujuan = '';
  async function muatIsian() {
    if (KOLOM) return;
    const [k, h] = await Promise.all(['../../website/isian.json', '../../website/index.html'].map((x) => fetch(x).then((r) => { if (!r.ok) throw 0; return x.endsWith('json') ? r.json() : r.text(); })));
    const d = new DOMParser().parseFromString(h, 'text/html'), rapat = (e) => e.textContent.replace(/\s+/g, ' ').trim(), B = {};
    d.querySelectorAll('[data-isi]').forEach((e) => { B[e.dataset.isi] = rapat(e); });
    d.querySelectorAll('[data-harga]').forEach((e) => { const a = rapat(e).split('–').map((x) => +x.replace(/\D/g, '')); B[e.dataset.harga] = [a[0], a[1] || a[0]]; });
    d.querySelectorAll('[data-daftar]').forEach((e) => { B[e.dataset.daftar] = [...e.children].map(rapat); });
    d.querySelectorAll('[data-gambar]').forEach((e) => { B[e.dataset.gambar] = `../../website/${e.getAttribute('src')}`; });
    B['kontak.wa'] = JSON.parse(d.querySelector('[type="application/ld+json"]').textContent).telephone.replace(/\D/g, '');
    B['kontak.instagram'] = d.querySelector('a[href*="instagram.com/"]').getAttribute('href').split('/').pop();
    BAWAAN = B; KOLOM = k;
  }
  const nilai = (k) => isi.isian[k] ?? BAWAAN[k];
  const sama = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const urut = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  function sebut(k) {
    const [g, x] = k.split('.'), kelompok = { ...Object.fromEntries([...LAYANAN, ...PAKET]) }[g];
    const n = x === 'gambar' ? 'Gambar' : x === 'isi' && PAKET.some(([id]) => id === g) ? 'Isi paket' : KOLOM?.[k]?.[0] || k;
    return kelompok ? `${n} ${kelompok}` : KONTAK.includes(k) ? n : `${n} (${RUANG.find((r) => r[1].includes(g))?.[0] || g})`;
  }
  const bedaIsian = (a = {}, b = {}) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !sama(a[k], b[k])).map(sebut);
  const sebutkan = (n) => (n.length > 4 ? `${n.slice(0, 3).join(', ')}, dan ${n.length - 3} lainnya` : n.join(', '));
  // Nilai yang belum benar tidak masuk draf; pesannya di bawah kolom dan menahan Terbitkan.
  function atur(k, v, pesan = '') {
    if (pesan) salah[k] = pesan;
    else { delete salah[k]; if (sama(v, BAWAAN[k])) delete isi.isian[k]; else isi.isian[k] = v; }
    tujuan = JANGKAR[k.split('.')[0].replace(/\d$/, '')] || 'layanan';
    berubah();
  }
  function kolom(k) {
    const [nama, jenis] = KOLOM[k], maks = +jenis || ({ daftar: 900, ig: 100 }[jenis] || 30); // ig: tautan profil boleh ditempel, disimpan nama akunnya saja
    const tampil = () => { const v = nilai(k); return jenis === 'wa' ? nomor(v) : jenis === 'daftar' ? v.join('\n') : jenis === 'harga' ? v.map((n) => n.toLocaleString('id-ID')) : v; };
    const galat = el('p', { className: 'catatan galat-kecil', role: 'alert' }), semula = el('button', { type: 'button', className: 'semula', textContent: 'Pakai yang semula' });
    const buat = (x, label) => { const i = el(maks > 60 && jenis !== 'ig' ? 'textarea' : 'input', { value: x, maxLength: maks, autocomplete: 'off', ...(maks > 60 && jenis !== 'ig' ? { rows: jenis === 'daftar' ? 6 : maks > 140 ? 4 : 2 } : {}), ...(['wa', 'harga'].includes(jenis) ? { inputMode: 'numeric' } : {}) }); i.dataset.kolom = k; i.setAttribute('aria-label', label); return i; };
    const awal = tampil(), masukan = jenis === 'harga' ? [buat(awal[0], `${nama} paling rendah`), buat(awal[1], `${nama} paling tinggi`)] : [buat(awal, nama)];
    const cek = () => {
      const t = masukan.map((i) => i.value.trim()), polos = t[0].replace(/[ \t]+/g, ' ');
      if (t.every((x) => !x)) return atur(k, BAWAAN[k]); // dikosongkan = tulisan semula
      if (jenis === 'wa') { let n = polos.replace(/\D/g, ''); if (n.startsWith('0')) n = `62${n.slice(1)}`; else if (n.startsWith('8')) n = `62${n}`; return atur(k, n, /^628\d{8,11}$/.test(n) ? '' : 'Nomornya belum lengkap. Contoh: 0812-3456-7890.'); }
      if (jenis === 'harga') { const h = t.map((x) => +x.replace(/\D/g, '')); return atur(k, h, !h[0] || !h[1] ? 'Isi dua-duanya. Harga pas? Tulis angka yang sama.' : h[0] < 1000 || h[1] > 1e8 ? 'Harganya di luar batas. Paling tinggi Rp100.000.000.' : h[1] < h[0] ? 'Harga paling tinggi masih di bawah harga paling rendah.' : ''); }
      if (/[<>]/.test(polos)) return atur(k, null, 'Tanda < dan > tidak bisa dipakai.');
      if (jenis === 'ig') { const n = polos.replace(/^.*instagram\.com\//, '').replace(/^@|[/?].*$/g, ''); return atur(k, n, /^[A-Za-z0-9._]{1,30}$/.test(n) ? '' : 'Tulis nama akunnya saja. Contoh: atelierduakenari.'); }
      if (jenis === 'daftar') { const b = t[0].split('\n').map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean), p = b.findIndex((x) => x.length > 90); return atur(k, b, b.length > 8 ? 'Paling banyak 8 baris.' : p >= 0 ? `Baris ${p + 1} terlalu panjang. Paling panjang 90 huruf.` : ''); }
      return atur(k, polos.replace(/\s+/g, ' '));
    };
    const isiUlang = () => masukan.forEach((i, n) => { i.value = [tampil()].flat()[n]; });
    masukan.forEach((i) => {
      i.oninput = () => { if (jenis === 'harga') i.value = i.value.replace(/\D/g, '').slice(0, 9).replace(/\B(?=(\d{3})+$)/g, '.'); cek(); };
      if (i.tagName === 'INPUT') i.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } }; // tombol Go di HP tidak boleh menerbitkan
      i.onblur = () => { if (!salah[k]) isiUlang(); }; // dirapikan sesudah selesai mengetik
    });
    semula.onclick = () => { atur(k, BAWAAN[k]); isiUlang(); masukan[0].focus(); };
    const kotak = el('div', { className: 'kolom' }, el('p', { className: 'kolom-nama', textContent: nama }), jenis === 'harga' ? el('div', { className: 'harga-dua' }, el('span', { textContent: 'Rp' }), masukan[0], el('span', { textContent: 'sampai Rp' }), masukan[1]) : masukan[0], galat, semula);
    segarkan.push(() => { galat.textContent = salah[k] || ''; masukan.forEach((i) => i.setAttribute('aria-invalid', !!salah[k])); semula.hidden = !(k in isi.isian) && !salah[k]; });
    return kotak;
  }
  function kolomGambar(k, nama, w, h) {
    const img = el('img', { width: w, height: h, alt: '', loading: 'lazy' }), pilih = el('input', { type: 'file', accept: 'image/*', hidden: true }), kabar = el('p', { className: 'catatan', role: 'status' });
    const ganti = el('button', { type: 'button', className: 'tombol', textContent: 'Ganti gambar', ariaLabel: `Ganti gambar ${nama}`, onclick: () => pilih.click() }), semula = el('button', { type: 'button', className: 'semula', textContent: 'Pakai yang semula', onclick: () => { kabar.textContent = ''; atur(k, BAWAAN[k]); } });
    pilih.onchange = async () => {
      const f = pilih.files[0]; pilih.value = ''; if (!f) return;
      ganti.disabled = true; kabar.textContent = 'Mengunggah gambar…';
      try {
        const b = await createImageBitmap(f).catch(() => { throw new Error('Berkas itu bukan foto yang bisa dibaca.'); }), s = Math.max(w / b.width, h / b.height), c = el('canvas', { width: w, height: h }), g = c.getContext('2d');
        g.fillStyle = '#FBF6EC'; g.fillRect(0, 0, w, h); g.drawImage(b, (w - b.width * s) / 2, (h - b.height * s) / 2, b.width * s, b.height * s); // digambar ulang: ukuran pas dan data lokasi foto hilang
        const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', .84)), path = `_website/gambar-${crypto.randomUUID()}.jpg`, { C, token } = window.DK_DASBOR;
        const r = await fetch(`${C.SUPABASE_URL}/storage/v1/object/undangan/${path}`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${await token()}`, 'Content-Type': 'image/jpeg', 'x-upsert': 'false' }, body: blob });
        if (!r.ok) throw new Error('Gambar belum terunggah. Coba lagi.');
        atur(k, path); kabar.textContent = s > 1.3 ? 'Terpasang di draf. Gambar ini kecil, jadi bisa terlihat buram.' : 'Terpasang di draf. Tengah gambar yang dipakai.';
      } catch (e) { kabar.textContent = e instanceof TypeError ? 'Sinyal putus. Gambar belum terunggah, coba lagi.' : e.message; }
      ganti.disabled = false;
    };
    segarkan.push(() => { const u = urlGambar(nilai(k)); if (img.getAttribute('src') !== u) img.src = u; semula.hidden = !(k in isi.isian); });
    return el('figure', { className: 'ganti-gambar' }, el('div', { className: 'pigura' }, img), el('figcaption', { textContent: nama }), ganti, semula, kabar, pilih);
  }
  function laci(id, judul, gambarnya, keadaan, ...anak) {
    const small = el('small'); segarkan.push(() => { small.textContent = keadaan(); });
    return el('details', { id: `laci-${id}`, className: 'laci laci-isi' }, el('summary', {}, el('img', { src: gambarnya, width: 64, height: 64, alt: '', loading: 'lazy' }), el('span', { className: 'laci-judul' }, el('b', { textContent: judul }), small)), el('div', { className: 'laci-dalam' }, anak.flat()));
  }
  function bagianIsian() {
    segarkan = []; salah = {};
    if (!KOLOM) return el('section', { className: 'kartu' }, el('h2', { textContent: 'Isi website' }), el('p', { className: 'catatan', textContent: 'Isi website belum bisa dimuat. Sakelar di bawah tetap bisa dipakai.' }), el('button', { type: 'button', className: 'tombol', textContent: 'Coba lagi', onclick: () => muat() }));
    const diubah = (cocok) => Object.keys(isi.isian).filter(cocok).length, hitung = (n, benda) => (n ? `${n} ${benda} sudah diubah` : 'Masih yang semula');
    const milik = (g) => Object.keys(KOLOM).filter((k) => k.split('.')[0] === g && !KONTAK.includes(k)), diPaket = (k) => PAKET.some(([id]) => k.startsWith(`${id}.`));
    const coba = el('a', { className: 'tombol', target: '_blank', rel: 'noopener', textContent: 'Coba chat ke nomor ini' }); segarkan.push(() => { coba.href = `https://wa.me/${nilai('kontak.wa')}`; });
    const kontak = KONTAK.map(kolom); kontak[0].append(coba);
    const paket = PAKET.map(([id], i) => {
      const b = el('b'), h = el('span'), img = el('img', { width: 960, height: 750, alt: '', loading: 'lazy' });
      segarkan.push(() => { b.textContent = nilai(`${id}.nama`); h.textContent = harga(nilai(`${id}.harga`)); const u = urlGambar(nilai(`${id}.gambar`)); if (img.getAttribute('src') !== u) img.src = u; });
      return el('details', { className: 'ruang-isi paket-isi', open: !i }, el('summary', {}, img, el('span', { className: 'laci-judul' }, b, h)), el('div', {}, ['harga', 'nama', 'cocok', 'isi'].map((x) => kolom(`${id}.${x}`))));
    });
    const tulisan = RUANG.map(([nama, grup, g]) => { const small = el('small'), ada = (k) => grup.includes(k.split('.')[0]) && !k.endsWith('.gambar') && !KONTAK.includes(k); segarkan.push(() => { small.textContent = hitung(diubah(ada), 'tulisan'); });
      return el('details', { className: 'ruang-isi' }, el('summary', {}, el('img', { src: `${W}rumah/${g}.webp`, width: 64, height: 64, alt: '', loading: 'lazy' }), el('span', { className: 'laci-judul' }, el('b', { textContent: nama }), small)), el('div', {}, grup.map((x) => { const l = LAYANAN.find((y) => y[0] === x); return [l && el('h3', { textContent: l[1] }), ...milik(x).map(kolom)]; }).flat().filter(Boolean))); });
    return el('section', { id: 'isi-website', ariaLabel: 'Isi website' },
      laci('kontak', 'WhatsApp dan kontak', `${G}telepon.webp`, () => `${nomor(nilai('kontak.wa'))} · @${nilai('kontak.instagram')}`, kontak),
      laci('harga', 'Harga dan isi paket', `${W}rumah/meja2.webp`, () => `Mulai ${rp(Math.min(...PAKET.map(([id]) => nilai(`${id}.harga`)[0])))}`, paket),
      laci('tulisan', 'Tulisan', `${G}buku.webp`, () => hitung(diubah((k) => !k.endsWith('.gambar') && !KONTAK.includes(k) && !diPaket(k)), 'tulisan'), tulisan),
      laci('gambar', 'Gambar', `${G}kamera.webp`, () => hitung(diubah((k) => k.endsWith('.gambar')), 'gambar'), el('div', { className: 'gambar-daftar' }, LAYANAN.map(([id, n]) => kolomGambar(`${id}.gambar`, n, 900, 473)), PAKET.map(([id, n]) => kolomGambar(`${id}.gambar`, n, 960, 750)))));
  }

  let versi = 0, isi, tayang = '', tayangIsian = {}, riwayat = [], sudahTutup = [];
  // Bentuk tetap untuk layar ini. Pengumuman yang sudah lewat waktunya dianggap mati, supaya sakelar lain tetap bisa diterbitkan.
  function rapi(x = {}) {
    const g = x.pengumuman || {}, hidup = !!g.nyala && Date.parse(g.sampai) > Date.now();
    return { pengumuman: { nyala: hidup, judul: g.judul || '', isi: g.isi || '', jenis: g.jenis || 'kabar', tempat: g.tempat || ['website'], sampai: Date.parse(g.sampai) > Date.now() ? g.sampai : `${lokal(Date.now() + 2 * 864e5).slice(0, 10)}T23:59:00+08:00` },
      layanan: x.layanan || [], bagian: x.bagian || [], tutup: x.tutup || [], isian: { ...x.isian } };
  }
  const inti = (x) => JSON.stringify({ ...x, isian: urut(x.isian), ...(x.pengumuman.nyala || x.pengumuman.judul || x.pengumuman.isi ? {} : { pengumuman: 0 }) }); // tanggal bawaan yang bergeser bukan ubahan

  async function muat(kabar = '') {
    const w = $('#website-isi');
    if (!w.children.length) w.append(el('p', { className: 'catatan', textContent: 'Memuat sakelar…' }));
    const siap = muatIsian().catch(() => {});
    try { riwayat = await rpc('sakelar_riwayat'); await siap; }
    catch (e) {
      const belum = /could not find|does not exist/i.test(e.message);
      w.replaceChildren(el('div', { className: 'kartu' }, el('p', { textContent: belum ? 'Sakelar ini belum dipasang di server. Website tetap tampil seperti biasa.' : `Sakelar belum bisa dimuat: ${e.message}` }), belum ? '' : el('button', { type: 'button', className: 'tombol', textContent: 'Coba lagi', onclick: () => muat() })));
      return;
    }
    versi = riwayat[0]?.versi || 0;
    const dasar = rapi(riwayat[0]?.isi), d = baca();
    tayang = inti(dasar); tayangIsian = dasar.isian; isi = rapi(dasar); sudahTutup = dasar.tutup;
    if (d?.isi && d.dari === versi) isi = rapi(d.isi);
    else if (d) { buang(); kabar ||= 'Website sudah diubah dari HP lain, jadi draf lama di HP ini tidak dipakai.'; }
    gambar(kabar);
  }

  function berubah() {
    const beda = inti(isi) !== tayang;
    try { beda ? localStorage.setItem(DRAF, JSON.stringify({ dari: versi, isi })) : localStorage.removeItem(DRAF); } catch {}
    $('#website-form').classList.toggle('berubah', beda);
    $('#website-terbit').disabled = !beda;
    segarkan.forEach((f) => f());
    $('#website-lihat').href = `../../website/?lihat=draf${tujuan && `#${tujuan}`}`;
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
    const form = el('form', { id: 'website-form', noValidate: true, onsubmit: terbitkan }, bagianIsian(),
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
    const kurang = Object.keys(salah)[0];
    if (kurang) { const i = $(`[data-kolom="${kurang}"]`); for (let d = i.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; k.textContent = `${sebut(kurang)} belum benar.`; i.focus(); return; }
    const baru = isi.tutup.filter((x) => !sudahTutup.includes(x)).map((x) => NAMA[x]), ubah = (x) => !sama(isi.isian[x], tayangIsian[x]), tanya = [];
    if (baru.length) tanya.push(`Tutup ${baru.join(', ')} sekarang? Semua acara yang sedang berjalan ikut berhenti memakainya.`);
    if (ubah('kontak.wa')) tanya.push(`Semua tombol WhatsApp pindah ke ${nomor(nilai('kontak.wa'))}. Nomornya sudah benar?`);
    for (const [id, n] of PAKET) if (ubah(`${id}.harga`)) tanya.push(`${n} jadi ${harga(nilai(`${id}.harga`))}.`);
    if (tanya.length && !confirm(tanya.join('\n\n'))) return;
    b.disabled = true; k.textContent = 'Menerbitkan…';
    try { await rpc('sakelar_simpan', { p_isi: { ...isi, pengumuman: { ...p, judul: p.judul.trim(), isi: p.isi.trim() } }, p_dari: versi }); buang(); await muat('Sudah terbit. Pengunjung melihatnya saat membuka halaman.'); }
    catch (g) { b.disabled = false; k.textContent = `Belum terbit: ${g.message}`; }
  }

  const ringkas = (x) => {
    const g = x.pengumuman, s = [...(x.layanan || []), ...(x.bagian || [])].map((id) => NAMA[id]);
    return [g?.nyala && `Pengumuman: ${g.judul}`, x.tutup?.length && `Ditutup: ${x.tutup.map((id) => NAMA[id]).join(', ')}`, s.length && `Disembunyikan: ${s.join(', ')}`].filter(Boolean).join('. ') || 'Semua tampil, tanpa pengumuman';
  };
  function kotakRiwayat() {
    const kirim = (tanya, f, p) => async (e) => {
      if (!confirm(tanya)) return;
      e.target.disabled = true;
      try { await rpc(f, { ...p, p_dari: versi }); buang(); await muat('Sudah dikembalikan.'); }
      catch (g) { e.target.disabled = false; $('#website-kabar').textContent = `Belum dikembalikan: ${g.message}`; }
    };
    const kini = riwayat[0]?.isi || {};
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Kembalikan' }),
      riwayat.length ? el('ol', { className: 'riwayat' }, riwayat.map((r, i) => {
        const diubah = i < riwayat.length - 1 || r.versi === 1 ? bedaIsian(riwayat[i + 1]?.isi.isian, r.isi.isian) : [], kembali = bedaIsian(kini.isian, r.isi.isian);
        return el('li', {}, el('p', { className: 'riwayat-judul' }, el('b', { textContent: diubah.length ? `Diubah: ${sebutkan(diubah)}` : ringkas(r.isi) })), el('p', { className: 'meta', textContent: `${kapan(r.pada)}${i ? '' : ' · sedang tayang'}` }),
          i ? el('button', { type: 'button', className: 'tombol riwayat-kembali', textContent: 'Pakai yang ini', onclick: kirim(`Pakai lagi website ${kapan(r.pada)}? Langsung berubah.\n\n${ringkas(r.isi)}.${kembali.length ? `\n\nIkut kembali: ${sebutkan(kembali)}.` : ''}`, 'sakelar_kembalikan', { p_versi: r.versi }) }) : '');
      })) : el('p', { className: 'catatan', textContent: 'Belum ada yang pernah diubah.' }),
      ringkas(kini) === ringkas({}) ? '' : el('button', { type: 'button', className: 'tombol', textContent: 'Buka dan tampilkan semua, tanpa pengumuman', onclick: kirim('Buka semua layanan, tampilkan semua bagian, dan copot pengumuman? Langsung berubah. Isi website tidak ikut berubah.', 'sakelar_simpan', { p_isi: Object.keys(kini.isian || {}).length ? { isian: kini.isian } : {} }) }));
  }
  window.DK_WEBSITE = { muat };
})();
