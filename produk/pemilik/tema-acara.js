// Tab "Tema" di dasbor pemilik: warna, huruf, dan hiasan pilihan pelanggan untuk semua layar tamu satu acara.
// Disimpan di events.config.theme.layar; dibaca bersama/tema.js, jadi TV, kuis, digicam, buku tamu, telepon, dan booth ikut tanpa diatur lagi.
// Lukisan undangan tidak ikut berubah (warnanya di "Atur acara"). Pilihan sebelum simpan terakhir ada di theme.layar_lama.
(() => {
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k === 'style' ? e.setAttribute('style', v) : (e[k] = v); e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR, T = () => window.DK_TEMA;
  const WARNA = [['Merah muda', '#FFD9E6', '#C2185B'], ['Hijau sage', '#DDE5D3', '#5C6B4A'], ['Biru langit', '#DCEBF7', '#1F5C99'], ['Marun krem', '#FBF6EC', '#5E1C26'],
    ['Biru tua emas', '#12204A', '#D2A955'], ['Hitam emas', '#17120F', '#E0A93B'], ['Ungu pesta', '#2A1240', '#F29AE0'], ['Kuning ceria', '#FFE88A', '#C62828']];
  const HURUF = [['Klasik', 'DM Serif Display', 'Jost'], ['Anggun', 'Playfair Display', 'Jost'], ['Tulisan tangan', 'Great Vibes', 'Cormorant Garamond'], ['Megah', 'Cinzel', 'Cormorant Garamond'], ['Ceria', 'Fredoka', 'Fredoka'], ['Komik', 'Bangers', 'Poppins']];
  const HIASAN = [['', 'Ikut gaya undangan'], ['taman', 'Taman bunga'], ['polos', 'Tanpa hiasan'], ['foto', 'Gambar dari pelanggan']];
  const HEX = /^#[0-9a-f]{6}$/i;
  let a = null, p = null, saran = [], awal = '', wadah = null;

  // Tiga saran warna dari gambar pelanggan. Gambar hanya dibaca di perangkat ini, tidak diunggah.
  async function dariGambar(file) {
    const img = await createImageBitmap(file), c = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0, 60, 60);
    const d = x.getImageData(0, 0, 60, 60).data, kotak = new Map();
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const k = [d[i], d[i + 1], d[i + 2]].map((v) => v >> 5).join(), q = kotak.get(k) || [0, 0, 0, 0];
      q[0] += d[i]; q[1] += d[i + 1]; q[2] += d[i + 2]; q[3]++; kotak.set(k, q);
    }
    const w = [...kotak.values()].map(([r, g, b, n]) => { const v = [r / n, g / n, b / n], mx = Math.max(...v), mn = Math.min(...v); return { hex: '#' + v.map((y) => Math.round(y).toString(16).padStart(2, '0')).join(''), n, jenuh: mx ? (mx - mn) / mx : 0, cerah: mx }; }).sort((m, n) => n.n - m.n);
    if (!w.length) throw new Error('Gambarnya kosong. Coba gambar lain.');
    const utama = w.slice().sort((m, n) => n.jenuh * (n.cerah / 255) * Math.sqrt(n.n) - m.jenuh * (m.cerah / 255) * Math.sqrt(m.n))[0].hex, dominan = w[0].hex;
    return [['Terang', T().campur(dominan, '#FFFFFF', 0.82), utama], ['Lembut', T().campur(utama, '#FFFFFF', 0.78), utama], ['Gelap', T().campur(utama, '#000000', 0.78), T().campur(utama, '#FFFFFF', 0.35)]];
  }

  const asal = () => ({ ...(a.config?.theme || {}), motif: a.style, layar: undefined });
  const tema = () => T().bersihkan({ ...asal(), layar: p });
  function pakaiWarna(bg, utama) { Object.assign(p, T().lengkapi(bg, utama)); }

  // Pratinjau kecil: warna, huruf, dan hiasan yang sama dengan layar aslinya.
  function pratinjau() {
    const t = tema(), n = (a.config?.names || []).filter(Boolean), nama = n.join(' & ') || a.config?.label || 'Nama & Nama';
    const bunga = t.hiasan ? t.hiasan === 'taman' : !['pixel', 'kota-neon', 'komik', 'bioskop', 'vinyl', 'strip', 'ulang-tahun-anak', 'minimal'].includes(a.style);
    const kotak = wadah.querySelector('.ta-pratinjau');
    kotak.setAttribute('style', `--b:${t.bg};--f:${t.fg};--a:${t.accent};--k:${t.card};--j:'${t.font_display}',Georgia,serif;--t:'${t.font_body}',sans-serif`);
    const pola = T().pola({ huruf: T().inisial(n), bingkai: t.bingkai, warna: t.fg, alpha: 0.12 });
    const foto = t.hiasan === 'foto' ? `background-image:linear-gradient(color-mix(in srgb,var(--b) 80%,transparent),color-mix(in srgb,var(--b) 80%,transparent)),url("${t.gambar}");background-size:cover;background-position:center` : '';
    const layar = (ket, kelas, ...isi) => el('figure', { className: 'ta-layar' }, el('div', { className: `ta-kanvas ${kelas}${bunga && kelas.includes('ta-tv') ? ' bunga' : ''}`, style: kelas.includes('ta-tv') ? foto : '' }, ...isi), el('figcaption', { textContent: ket }));
    const cetak = el('div', { className: 'ta-cetak' }, el('i'), el('i'), el('b', { textContent: nama })); cetak.style.backgroundImage = pola;
    kotak.replaceChildren(
      layar('Layar TV', 'ta-tv', el('small', { textContent: 'Selamat datang di pernikahan' }), el('b', { textContent: nama }), el('span', { className: 'ta-garis' })),
      layar('Kuis di TV', 'ta-tv ta-tengah', el('b', { className: 'aksen', textContent: 'Selamat para juara!' }), el('div', { className: 'ta-podium' }, el('i', { textContent: '2' }), el('i', { textContent: '1' }), el('i', { textContent: '3' }))),
      layar('HP tamu', 'ta-hp', el('b', { textContent: nama }), el('div', { className: 'ta-kartu', textContent: 'Kirim ucapan dan foto kalian' }), el('span', { className: 'ta-tombol', textContent: 'Buka kamera' })),
      layar('Bingkai foto', 'ta-hp ta-meja', cetak));
    // huruf pilihan dimuat hanya di dasbor untuk pratinjau
    const id = `ta-huruf-${t.font_display}-${t.font_body}`.replace(/\W/g, '');
    if (!document.getElementById(id)) document.head.append(el('link', { id, rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${[...new Set([t.font_display, t.font_body])].map((f) => `family=${f.replace(/ /g, '+')}`).join('&')}&display=swap` }));
    wadah.querySelector('#ta-simpan').disabled = JSON.stringify(p) === awal;
  }

  async function simpan(layar, pesan) {
    const lama = a.config?.theme || {}, status = wadah.querySelector('#ta-status'), semua = [...wadah.querySelectorAll('button')];
    semua.forEach((b) => { b.disabled = true; }); status.textContent = 'Menyimpan…';
    try {
      const theme = { ...lama, layar, layar_lama: lama.layar || null };
      if (!layar) delete theme.layar;
      const hasil = await D().simpanIsi({ theme });
      muat(hasil); wadah.querySelector('#ta-status').textContent = pesan;
    } catch (err) { semua.forEach((b) => { b.disabled = false; }); status.textContent = `Belum tersimpan: ${err.message} Coba lagi.`; }
  }

  function gambar() {
    const pilihan = (nama, daftar, cocok, pakai, isi) => el('div', { className: 'ta-pilihan', role: 'group', ariaLabel: nama }, daftar.map((x) => { const b = el('button', { type: 'button', className: 'ta-pil', ariaPressed: String(cocok(x)) }, ...isi(x)); b.onclick = () => { pakai(x); gambar(); }; return b; }));
    const contoh = ([nama, bg, w]) => { const s = T().lengkapi(bg, w); return [el('span', { className: 'ta-contoh', ariaHidden: 'true', style: `--b:${s.bg};--a:${s.accent};--k:${s.card}` }), nama]; };
    const cocokWarna = ([, bg, w]) => { const s = T().lengkapi(bg, w); return s.bg === p.bg && s.accent === p.accent; };
    const t = tema();
    const bg = el('input', { type: 'color', value: (HEX.test(p.bg || '') ? p.bg : t.bg).toLowerCase() }), utama = el('input', { type: 'color', value: (HEX.test(p.accent || '') ? p.accent : t.accent).toLowerCase() });
    bg.onchange = utama.onchange = () => { pakaiWarna(bg.value, utama.value); gambar(); };
    const berkas = el('input', { type: 'file', accept: 'image/*', className: 'sembunyi', tabIndex: -1 }), ket = el('p', { className: 'catatan', role: 'status' });
    const ambil = el('button', { type: 'button', className: 'tombol', textContent: 'Ambil warna dari gambar pelanggan' }); ambil.onclick = () => berkas.click();
    berkas.onchange = async () => { const f = berkas.files[0]; if (!f) return; try { saran = await dariGambar(f); pakaiWarna(saran[0][1], saran[0][2]); gambar(); } catch (err) { ket.textContent = `Gambar tidak bisa dibaca. ${err.message}`; } };
    const latar = el('input', { type: 'file', accept: 'image/*', className: 'sembunyi', tabIndex: -1 }), ketLatar = el('p', { className: 'catatan', role: 'status', textContent: p.hiasan === 'foto' && !p.gambar ? 'Pilih gambarnya dulu. Sebelum itu, layar tampil tanpa hiasan.' : '' });
    const pilihLatar = el('button', { type: 'button', className: 'tombol', textContent: p.gambar ? 'Ganti gambar' : 'Pilih gambar' }); pilihLatar.onclick = () => latar.click();
    latar.onchange = async () => { const f = latar.files[0]; if (!f) return; const acara = a; pilihLatar.disabled = true; ketLatar.textContent = 'Mengunggah gambar…'; try { const x = await window.DK_ISI.unggahUntuk(a.slug, f); if (acara !== a) return; p.gambar = x.src; gambar(); } catch (err) { pilihLatar.disabled = false; ketLatar.textContent = err.message; } };
    const lain = D().daftarAcara().filter((x) => x.id !== a.id && x.config?.theme?.layar), dari = el('select', {}, new Option('Pilih acara…', ''), lain.map((x) => new Option(D().nama(x), x.id)));
    dari.onchange = () => { const x = lain.find((y) => y.id === dari.value); if (x) { p = { ...x.config.theme.layar }; gambar(); } };
    const tersimpan = a.config?.theme?.layar, lama = a.config?.theme?.layar_lama;
    const btn = (teks, fn, id = '') => { const b = el('button', { type: 'button', className: `tombol${id ? ' utama' : ''}`, textContent: teks }); if (id) b.id = id; b.onclick = fn; return b; };
    const status = wadah.querySelector('#ta-status')?.textContent || '';
    const isi = el('div', { className: 'ta' },
      el('section', { className: 'kartu ta-atur' }, el('h2', { textContent: 'Tema semua layar' }),
        el('p', { className: 'catatan', textContent: 'Satu pilihan di sini dipakai TV, kuis, HP tamu, dan bingkai foto. Warna lukisan undangan diatur di "Atur acara".' }),
        el('h3', { textContent: '1. Warna' }), ambil, berkas, ket,
        saran.length > 0 && pilihan('Saran dari gambar', saran, cocokWarna, ([, b, w]) => pakaiWarna(b, w), contoh),
        el('p', { className: 'label', textContent: 'Atau pilih yang sudah jadi' }), pilihan('Warna jadi', WARNA, cocokWarna, ([, b, w]) => pakaiWarna(b, w), contoh),
        el('div', { className: 'dua ta-warna' }, el('label', {}, 'Warna latar ', bg), el('label', {}, 'Warna utama ', utama)),
        el('p', { className: 'catatan', textContent: 'Warna yang bikin tulisan susah dibaca dirapikan otomatis.' }),
        el('h3', { textContent: '2. Huruf' }), pilihan('Huruf', HURUF, ([, d, b]) => t.font_display === d && t.font_body === b, ([, d, b]) => { p.font_display = d; p.font_body = b; }, ([n]) => [n]),
        el('h3', { textContent: '3. Hiasan layar TV' }), pilihan('Hiasan', HIASAN, ([k]) => (p.hiasan || '') === k, ([k]) => { if (k) p.hiasan = k; else delete p.hiasan; }, ([, n]) => [n]),
        p.hiasan === 'foto' && el('div', {}, pilihLatar, latar, ketLatar),
        lain.length > 0 && el('label', { className: 'ta-lain' }, 'Atau salin tema dari acara lain', dari),
        el('div', { className: 'tombol-baris ta-simpan-baris' }, btn('Simpan tema', () => simpan(p, 'Tersimpan. Layar yang sedang terbuka ikut berubah setelah dimuat ulang.'), 'ta-simpan'),
          lama && btn('Kembali ke tema sebelumnya', () => simpan(lama, 'Tema sebelumnya dipakai lagi.')), tersimpan && btn('Ikut warna undangan', () => simpan(undefined, 'Semua layar kembali ikut warna undangan.'))),
        el('p', { id: 'ta-status', className: 'catatan', role: 'status', textContent: status })),
      el('section', { className: 'kartu ta-lihat', ariaLabel: 'Pratinjau' }, el('div', { className: 'ta-pratinjau', tabIndex: 0 })));
    const fokus = document.activeElement?.closest?.('.ta-pilihan') && wadah.contains(document.activeElement) ? [document.activeElement.parentElement.ariaLabel, document.activeElement.textContent] : null;
    const geser = wadah.querySelector('.ta-pratinjau')?.scrollLeft || 0; wadah.replaceChildren(isi); pratinjau(); wadah.querySelector('.ta-pratinjau').scrollLeft = geser;
    if (fokus) [...wadah.querySelectorAll('.ta-pilihan')].find((x) => x.ariaLabel === fokus[0])?.querySelectorAll('button').forEach((b) => { if (b.textContent === fokus[1]) b.focus({ preventScroll: true }); });
  }

  function muat(acara) {
    if (a?.id !== acara.id) saran = [];
    a = acara; wadah = document.querySelector('#tema-acara'); p = { ...(a.config?.theme?.layar || {}) }; awal = JSON.stringify(p);
    wadah.replaceChildren(); gambar();
  }
  window.DK_TEMA_ACARA = { muat };
})();
