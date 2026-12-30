// Tab "Buku Tamu" di dasbor pemilik: sakelar per fitur, ubah/hapus/kembalikan catatan tamu & hadiah, tempel catatan
// kertas dari Excel, dan sembunyikan foto buku tamu. Fungsi server: produk/buku-tamu-digital/supabase/guestbook.sql
// (bagian "Pemilik mandiri", hanya pemilik acara). Teks tamu hanya lewat textContent.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) k.includes('-') || k === 'role' ? e.setAttribute(k, v) : e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR;
  const rest = (p, opt) => D().api(`/rest/v1/${p}`, opt);
  const rpc = (f, isi) => rest(`rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const jam = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Makassar' });
  const rp = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
  const JENIS = { amplop: 'Amplop', kado: 'Kado', transfer: 'Transfer', lainnya: 'Lainnya' };
  const ASAL = { keluarga: 'Keluarga', kantor: 'Kantor', teman: 'Teman', lainnya: 'Lainnya' };
  const PIHAK = { pria: 'Pihak pria', wanita: 'Pihak wanita', keluarga: 'Keluarga', teman: 'Teman' };
  const BAHASA = { id: 'Indonesia', en: 'Inggris', 'id+en': 'Dua bahasa, tamu memilih' };
  const PER = 10; // daftar pendek supaya menu di bawahnya tetap terjangkau; tamu lain lewat Cari
  let a = null, tamu = [], hadiah = [], undangan = [], riwayat = [], foto = [], urls = {}, cari = '', batas = PER, tempel = [];

  const nama = (c) => c?.guests?.name || c?.nama || 'Tamu';
  const milik = (c) => hadiah.filter((h) => h.checkin_id === c.id);
  const g = () => a.config?.guestbook || {};
  const kunciNama = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  function paket() {
    const p = a.config?.paket?.['buku-tamu-digital'];
    if (!p) return a.config?.is_sample ? { foto: 1, meja: 1, tamu: 1, checkin: 1, kapsul: 1 } : null;
    const t = Array.isArray(p.tambahan) ? p.tambahan : [], meja = p.pilihan === 'meja-tamu';
    return { foto: p.pilihan === 'polaroid', meja, tamu: meja || t.includes('checkin'), checkin: t.includes('checkin'), kapsul: t.includes('kapsul') };
  }
  const kelompok = (l, f) => l.reduce((m, x) => m.set(f(x), [...(m.get(f(x)) || []), x]), new Map());
  const semua = async (jalur) => { // server memberi paling banyak 1000 baris sekali minta
    for (let i = 0, isi = []; ; i += 1000) { const r = await rest(`${jalur}&limit=1000&offset=${i}`); isi = isi.concat(r); if (r.length < 1000) return isi; }
  };
  const salah = (e) => (/gb_|schema cache|PGRST/i.test(e.message) ? 'Bagian ini belum dipasang di database.' : `${e.message[0].toUpperCase()}${e.message.slice(1)}`);

  async function data() {
    const q = `event_id=eq.${a.id}`, id = a.id;
    const r = await Promise.all([semua(`guestbook_checkins?${q}&select=*,guests(name)&order=at.desc,id.asc`), semua(`guestbook_gifts?${q}&select=*&order=created_at.asc,id.asc`),
      semua(`guests?${q}&select=id,name&order=name.asc,id.asc`), rpc('gb_catatan_daftar', { p_event: a.id }), semua(`guestbook_entries?${q}&select=id,guest,kind,r2_key,hidden,created_at&order=created_at.desc,id.asc`)]);
    if (a.id === id) [tamu, hadiah, undangan, riwayat, foto] = r;
  }
  async function muat(acara) {
    if (a?.id !== acara.id) { cari = ''; batas = PER; tempel = []; urls = {}; tamu = hadiah = undangan = riwayat = foto = []; }
    a = acara;
    const wadah = $('#buku-tamu-acara');
    if (!paket()) { wadah.replaceChildren(window.DK_KOSONG('buku', 'Belum ada di paket acara ini', 'Pilih Buku Tamu Digital di tab Atur acara, lalu simpan.', el('a', { className: 'tombol', href: `#acara/${a.slug}/atur`, textContent: 'Buka Atur acara' }))); return; }
    wadah.replaceChildren(el('p', { className: 'catatan', role: 'status', textContent: 'Memuat catatan buku tamu…' }));
    const ini = a.id;
    try { await data(); } catch (e) {
      if (a.id !== ini) return;
      wadah.replaceChildren(el('div', { className: 'kartu' }, el('p', { role: 'alert', textContent: salah(e) }), el('button', { type: 'button', className: 'tombol', textContent: 'Coba lagi', onclick: () => muat(a) }))); return;
    }
    if (a.id !== ini) return;
    wadah.replaceChildren(kartuSakelar(), kartuTeks(), kartuCatatan(), kartuTempel(), kartuFoto(), kartuRiwayat());
    gambar(); gambarRiwayat();
  }
  // Dipanggil SESUDAH perubahan berhasil: gagal memuat ulang tidak boleh terbaca sebagai gagal menyimpan.
  async function selesai(teks, id) {
    try { await data(); } catch { kabar(`${teks} Daftar di bawah belum diperbarui, ketuk Muat ulang.`); return; }
    gambar(); gambarRiwayat(); kabar(teks, typeof id === 'function' ? id() : id);
  }

  // ---------- kabar di bawah layar: hasil terakhir + tombol Kembalikan ----------
  function kabar(teks, id) {
    const k = $('#buku-kabar'); k.replaceChildren(el('span', { textContent: teks }));
    if (id) k.append(el('button', { type: 'button', className: 'tombol kecil', textContent: 'Kembalikan', onclick: (e) => kembalikan(id, e.target) }));
  }
  async function kembalikan(id, tombol) {
    tombol.disabled = true;
    try { await rpc('gb_catatan_kembalikan', { p_id: id }); await selesai('Sudah dikembalikan.'); }
    catch (e) { tombol.disabled = false; kabar(`Belum dikembalikan. ${salah(e)}`); }
  }

  // ---------- 1. sakelar ----------
  function kartuSakelar() {
    const p = paket(), pesan = el('p', { className: 'catatan', role: 'status' });
    const baris = (judul, ket, nyala, ada, ubah) => {
      const c = el('input', { type: 'checkbox', role: 'switch', checked: nyala && ada, disabled: !ada });
      const tulis = el('small', { textContent: ada ? ket(c.checked) : 'Tidak ada di paket acara ini' });
      c.onchange = async () => {
        c.disabled = true; pesan.textContent = 'Menyimpan…';
        try { a.config = { ...a.config, guestbook: await rpc('gb_atur', { p_event: a.id, p_ubah: ubah(c.checked) }) }; pesan.textContent = `${judul} ${c.checked ? 'menyala' : 'dimatikan'}.`; if (judul === 'Catat nominal') gambar(); }
        catch (e) { c.checked = !c.checked; pesan.textContent = `Belum berubah. ${salah(e)}`; }
        c.disabled = false; tulis.textContent = ket(c.checked); c.focus();
      };
      return el('label', { className: 'buku-sakelar' }, el('span', {}, el('b', { textContent: judul }), tulis), c);
    };
    const fitur = (k, judul, ada, on, off) => baris(judul, (n) => (n ? on : off), g().mati?.[k] !== true, !!ada, (n) => ({ mati: { [k]: !n } }));
    const bahasa = el('select', {}, Object.entries(BAHASA).map(([v, t]) => new Option(t, v, false, (g().bahasa || 'id') === v)));
    bahasa.onchange = async () => {
      const lama = g().bahasa || 'id'; bahasa.disabled = true;
      try { a.config = { ...a.config, guestbook: await rpc('gb_atur', { p_event: a.id, p_ubah: { bahasa: bahasa.value } }) }; pesan.textContent = 'Bahasa tersimpan.'; }
      catch (e) { bahasa.value = lama; pesan.textContent = `Belum berubah. ${salah(e)}`; }
      bahasa.disabled = false;
    };
    return el('section', { className: 'kartu', id: 'buku-sakelar' }, el('h2', { textContent: 'Nyala atau mati' }), el('div', { className: 'buku-daftar-sakelar' },
      fitur('ucapan', 'Ucapan tamu', true, 'Tamu bisa menulis di buku tamu dan undangan', 'Tamu tidak bisa menulis ucapan baru'),
      fitur('tv', 'Layar TV', true, 'Ucapan tampil di TV', 'TV hanya menampilkan nama pengantin'),
      fitur('sambutan', 'Sambutan tamu di TV', p.checkin, 'Kenari membawa pita nama tiap tamu check-in', 'TV tidak menyapa tamu yang datang'),
      fitur('foto', 'Polaroid & gambar', p.foto, 'Tablet menerima foto dan gambar', 'Tablet tidak menerima foto baru'),
      fitur('tamu', 'Pencatatan tamu', p.tamu, 'Kru bisa mencatat tamu yang datang', 'Kru tidak bisa mencatat tamu baru'),
      fitur('hadiah', 'Pencatatan hadiah', p.meja, 'Kru bisa mencatat amplop dan kado', 'Kru tidak bisa mencatat hadiah baru'),
      baris('Catat nominal', (n) => (n ? 'Kolom isi amplop tampil di HP kru' : 'Isi amplop tidak ditanyakan'), g().catat_nominal === true, !!p.meja, (n) => ({ catat_nominal: n })),
      fitur('kapsul', 'Kapsul waktu', p.kapsul, 'Tamu bisa menitip pesan untuk tahun depan', 'Tidak menerima pesan baru, yang lama tetap aman')),
    el('label', {}, 'Bahasa halaman tamu', bahasa), pesan);
  }

  // ---------- tulisan di layar tamu ----------
  // [kunci, label, bawaan, batas]: sama dengan TEKS di buku-tamu-digital/bersama/data.js dan gb_atur (dijaga uji-buku.py)
  const TEKS = [['ajakan', 'Kalimat ajakan', 'Tulis ucapan dan doa. Nanti muncul di layar acara.', 90], ['kirim', 'Tombol kirim', 'Kirim ucapan', 24], ['terima', 'Sesudah terkirim', 'Terima kasih!', 28],
    ['terbang', 'Kalimat di bawahnya', 'Ucapan sedang terbang ke layar.', 60], ['tv', 'Judul di TV', 'Ucapan & doa untuk', 30], ['tv_qr', 'Di bawah QR TV', 'Pindai, lalu tulis ucapan', 32]];
  function kartuTeks() {
    const pesan = el('p', { className: 'catatan', role: 'status' }), isian = TEKS.map(([k, , bawaan, n]) => [k, el('input', { maxLength: n, placeholder: bawaan, autocomplete: 'off' })]);
    const isi = () => { for (const [k, i] of isian) i.value = g().teks?.[k] || ''; balik.hidden = !g().teks_lama; };
    const kirim = async (teks, tombol, kabar) => {
      tombol.disabled = true; pesan.textContent = 'Menyimpan…';
      try { a.config = { ...a.config, guestbook: await rpc('gb_atur', { p_event: a.id, p_ubah: { teks } }) }; isi(); pesan.textContent = `${kabar} TV yang sedang menyala perlu dibuka ulang.`; }
      catch (e) { pesan.textContent = `Belum tersimpan. ${salah(e)}`; }
      tombol.disabled = false;
    };
    const simpan = el('button', { type: 'submit', className: 'tombol utama', textContent: 'Simpan tulisan' });
    const balik = el('button', { type: 'button', className: 'tombol', textContent: 'Kembalikan tulisan sebelumnya', onclick: () => kirim(g().teks_lama, balik, 'Tulisan sebelumnya dikembalikan.') });
    const f = el('form', { className: 'buku-isian' }, TEKS.map(([, label], n) => el('label', {}, label, isian[n][1])), el('div', { className: 'tombol-baris' }, simpan, balik,
      el('a', { className: 'tombol', href: `../buku-tamu-digital/tulis/?e=${encodeURIComponent(a.slug)}`, target: '_blank', rel: 'noopener', textContent: 'Lihat halaman tamu' })), pesan);
    f.onsubmit = (e) => {
      e.preventDefault(); const teks = Object.fromEntries(isian.map(([k, i]) => [k, i.value.trim()]).filter(([, v]) => v));
      if (/[<>]/.test(Object.values(teks).join(''))) { pesan.textContent = 'Tanda < dan > tidak boleh dipakai.'; return; }
      kirim(teks, simpan, 'Tulisan tersimpan.');
    };
    isi();
    return el('details', { className: 'kartu', id: 'buku-teks' }, el('summary', { textContent: 'Tulisan di layar tamu' }), el('p', { className: 'catatan', textContent: 'Kosongkan untuk memakai tulisan bawaan. Halaman berbahasa Inggris tidak ikut berubah.' }), f);
  }

  // ---------- 2. catatan tamu & hadiah ----------
  function kartuCatatan() {
    const c = el('input', { type: 'search', id: 'buku-cari', value: cari, placeholder: 'Nama atau nomor hadiah', autocomplete: 'off' });
    c.oninput = () => { cari = c.value; batas = PER; gambar(); };
    const ulang = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Muat ulang' });
    ulang.onclick = async () => { ulang.disabled = true; try { await data(); gambar(); gambarRiwayat(); kabar('Catatan terbaru sudah dimuat.'); } catch (e) { kabar(salah(e)); } ulang.disabled = false; };
    return el('section', { id: 'buku-catatan' }, el('div', { className: 'baris-judul' }, el('h2', { textContent: 'Tamu & hadiah' }), ulang), el('p', { id: 'buku-ringkas', className: 'catatan' }),
      el('label', {}, 'Cari catatan', c), el('div', { id: 'buku-kabar', className: 'buku-kabar', role: 'status' }), el('ul', { id: 'buku-daftar', className: 'daftar' }), el('div', { id: 'buku-lagi' }));
  }
  function gambar() {
    const daftar = $('#buku-daftar'); if (!daftar) return;
    const k = kunciNama(cari), cocok = tamu.filter((c) => !k || kunciNama(nama(c)).includes(k) || milik(c).some((h) => (h.nomor || '').toLowerCase().includes(k)));
    $('#buku-ringkas').textContent = `${tamu.length} catatan tamu, ${tamu.reduce((s, c) => s + c.pax, 0)} orang, ${hadiah.length} hadiah`;
    daftar.replaceChildren(...cocok.slice(0, batas).map(barisTamu));
    if (!cocok.length) daftar.append(el('li', { className: 'catatan', textContent: tamu.length ? 'Tidak ada nama yang cocok.' : 'Belum ada tamu tercatat. Catatan dari meja penerima muncul di sini.' }));
    $('#buku-lagi').replaceChildren(...(cocok.length > batas ? [el('button', { type: 'button', className: 'tombol lebar', textContent: `Tampilkan ${Math.min(PER, cocok.length - batas)} lagi`, onclick: () => { batas += PER; gambar(); } })] : []));
  }
  function aksi(jenis, x, siapa, li) {
    const t = (teks, kelas, klik) => el('button', { type: 'button', className: `tombol kecil ${kelas}`, textContent: teks, 'aria-label': `${teks} ${siapa}`, onclick: klik });
    const baris = el('div', { className: 'tombol-baris' }, t('Ubah', '', () => { baris.hidden = true; const f = formUbah(jenis, x, () => { f.remove(); baris.hidden = false; baris.firstChild.focus(); }); baris.after(f); f.querySelector('input, select').focus(); }),
      t('Hapus', 'bahaya', async (e) => {
        e.target.disabled = true; const n = jenis === 'hadir' ? milik(x).length : 0;
        try { const id = await rpc('gb_catatan_hapus', { p_jenis: jenis, p_id: x.id }); await selesai(`${siapa}${n ? ` dan ${n} hadiahnya` : ''} dihapus.`, id); $('#buku-kabar button')?.focus(); }
        catch (err) { e.target.disabled = false; kabar(`Belum dihapus. ${salah(err)}`); }
      }));
    return baris;
  }
  function barisTamu(c) {
    const h = milik(c), ket = [`${c.pax} orang`, !c.guest_id && 'tanpa undangan', c.asal && ASAL[c.asal], c.pihak && PIHAK[c.pihak], jam(c.at)].filter(Boolean).join(' · ');
    const li = el('li', { className: 'buku-tamu' }, el('b', { textContent: nama(c) }), el('span', { className: 'waktu', textContent: ket }), aksi('hadir', c, nama(c)));
    if (h.length) li.append(el('ul', { className: 'buku-hadiah' }, h.map((x) => el('li', {}, el('span', { textContent: [x.nomor, JENIS[x.jenis], x.nominal != null && rp(x.nominal)].filter(Boolean).join(' · ') }), x.catatan ? el('span', { className: 'waktu', textContent: x.catatan }) : '',
      aksi('hadiah', x, `${JENIS[x.jenis].toLowerCase()} dari ${nama(c)}`)))));
    return li;
  }
  const pilih = (daftar, nilai, kosong) => el('select', {}, kosong ? new Option(kosong, '', false, !nilai) : '', Object.entries(daftar).map(([v, t]) => new Option(t, v, false, v === nilai)));
  function formUbah(jenis, x, tutup) {
    const isian = jenis === 'hadir' ? {
      ...(!x.guest_id && { nama: ['Nama', el('input', { value: x.nama || '', maxLength: 80, required: true })] }),
      pax: ['Jumlah orang', el('input', { type: 'number', inputMode: 'numeric', min: 1, max: 50, value: x.pax, required: true })],
      ...(!x.guest_id && { asal: ['Asal', pilih(ASAL, x.asal, 'Belum diisi')] }), pihak: ['Tamu dari', pilih(PIHAK, x.pihak, 'Belum diisi')],
    } : {
      jenis: ['Jenis', pilih(JENIS, x.jenis)], ...((g().catat_nominal || x.nominal != null) && { nominal: ['Isi amplop (Rp)', el('input', { inputMode: 'numeric', maxLength: 18, value: x.nominal ?? '' })] }),
      catatan: ['Catatan', el('input', { maxLength: 300, value: x.catatan || '' })], nomor: ['Nomor stempel', el('input', { maxLength: 7, value: x.nomor || '', placeholder: 'A-12', autocapitalize: 'characters' })],
      checkin_id: ['Hadiah dari', el('select', {}, tamu.map((c) => new Option(nama(c), c.id, false, c.id === x.checkin_id)))],
    };
    const st = el('p', { className: 'catatan', role: 'status' }), simpan = el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Simpan' });
    const f = el('form', { className: 'buku-form' }, Object.values(isian).map(([t, i]) => el('label', {}, t, i)), jenis === 'hadir' && x.guest_id ? el('p', { className: 'catatan', textContent: 'Nama tamu undangan diubah di tab Tamu.' }) : '',
      el('div', { className: 'tombol-baris' }, simpan, el('button', { type: 'button', className: 'tombol kecil', textContent: 'Batal', onclick: tutup })), st);
    f.onsubmit = async (e) => {
      e.preventDefault(); const isi = {}, lama = {};
      for (const [k, [, i]] of Object.entries(isian)) {
        let v = i.value.trim() || null;
        if (k === 'pax') v = Number(v); if (k === 'nomor' && v) v = v.toUpperCase().replace(/\s+/g, '');
        if (k === 'nominal' && v !== null) { v = uang(v); if (v === null) { st.textContent = 'Isi amplop ditulis dengan angka, misalnya 100.000.'; i.focus(); return; } }
        if (v !== (x[k] ?? null)) { isi[k] = v; lama[k] = x[k] ?? null; }
      }
      if (!Object.keys(isi).length) return tutup();
      simpan.disabled = true; st.textContent = 'Menyimpan…';
      try { await rpc('gb_catatan_ubah', { p_jenis: jenis, p_id: x.id, p_lama: lama, p_isi: isi }); tutup(); await selesai('Perubahan tersimpan.', () => riwayat[0]?.id); }
      catch (err) { simpan.disabled = false; st.textContent = `Belum tersimpan. ${salah(err)}`; }
    };
    return f;
  }

  // ---------- 3. tempel dari Excel ----------
  // "Rp 100.000", "100.000,00", "100rb", "1,5 jt" → rupiah; yang tidak terbaca → null
  function uang(s) {
    const m = String(s).toLowerCase().replace(/rp\.?|\s/g, '').match(/^(\d[\d.,]*)(rb|ribu|k|jt|juta)?$/); if (!m) return null;
    const ribuan = /^\d{1,3}([.,]\d{3})+$/.test(m[1]);
    const n = m[2] && !ribuan ? parseFloat(m[1].replace(',', '.')) : Number(m[1].replace(/[.,]\d{1,2}$/, '').replace(/\D/g, ''));
    const v = Math.round(n * ({ rb: 1e3, ribu: 1e3, k: 1e3, jt: 1e6, juta: 1e6 }[m[2]] || 1));
    return v >= 0 && v < 1e12 ? v : null;
  }
  const KOLOM = [['nama', /nama|tamu/], ['pax', /orang|jumlah|pax/], ['jenis', /jenis|hadiah|kado/], ['nominal', /nominal|isi|rp|uang/], ['catatan', /catatan|ket/], ['nomor', /nomor|stempel|^no\b/], ['asal', /asal|dari/]];
  function bacaTempel(teks) {
    const baris = teks.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(l.includes('\t') ? '\t' : ';').map((x) => x.trim().replace(/^"|"$/g, '')));
    let urut = ['nama', 'pax', 'jenis', 'nominal', 'catatan'];
    if (baris[0]?.some((x) => /^nama/i.test(x))) { urut = baris.shift().map((x) => KOLOM.find(([, r]) => r.test(x.toLowerCase()))?.[0]); }
    const undang = kelompok(undangan, (x) => kunciNama(x.name)), ada = kelompok(tamu, (c) => kunciNama(nama(c))), lihat = new Set();
    return baris.map((kol) => {
      const v = {}; urut.forEach((k, i) => { if (k && !v[k]) v[k] = kol[i] || ''; });
      const b = { id: crypto.randomUUID(), pax: 1 }, t = { b, nama: v.nama || '', salah: '', ket: '', pakai: true }, kn = kunciNama(v.nama);
      if (!kn) t.salah = 'Namanya kosong'; else if (v.nama.length > 80) t.salah = 'Namanya lebih dari 80 huruf';
      if (v.pax) { const n = Number(v.pax.replace(/\s*(orang|org)$/i, '')); if (Number.isInteger(n) && n >= 1 && n <= 50) b.pax = n; else t.salah ||= `Jumlah orang "${v.pax}" tidak terbaca`; }
      const cocok = undang.get(kn) || [], tercatat = ada.get(kn) || [];
      if (cocok.length === 1) b.guest_id = cocok[0].id; else b.nama = v.nama;
      if (v.asal && !b.guest_id) b.asal = ASAL[v.asal.toLowerCase()] ? v.asal.toLowerCase() : 'lainnya';
      const j = (v.jenis || '').toLowerCase(), nominal = v.nominal && !/^[-0]+$/.test(v.nominal) ? uang(v.nominal) : undefined;
      if (nominal === null) t.salah ||= `Nominal "${v.nominal}" tidak terbaca`;
      if ((j && !/^(-|tidak ada|tidak|kosong)$/.test(j)) || nominal || v.catatan || v.nomor) {
        const jenis = !j || /amplop|angpao|uang/.test(j) ? (!j && !nominal ? 'lainnya' : 'amplop') : /transfer|^tf|qris/.test(j) ? 'transfer' : /kado|barang/.test(j) ? 'kado' : 'lainnya';
        const cat = [jenis === 'lainnya' && j !== 'lainnya' ? v.jenis : '', v.catatan].filter(Boolean).join(', ').slice(0, 300);
        b.hadiah = { id: crypto.randomUUID(), jenis, ...(nominal && g().catat_nominal && { nominal }), ...(cat && { catatan: cat }), ...(v.nomor && { nomor: v.nomor.toUpperCase().replace(/\s+/g, '') }) };
        if (nominal && !g().catat_nominal) t.ket = 'nominal tidak disimpan karena sakelarnya mati';
      }
      if (b.guest_id && tercatat.some((c) => c.guest_id === b.guest_id)) { t.ket = b.hadiah ? 'sudah hadir, hadiahnya ditambahkan' : 'sudah tercatat'; if (!b.hadiah) t.pakai = false; }
      else if (tercatat.length || lihat.has(kn)) { t.ket = lihat.has(kn) ? 'nama ini dua kali di tempelan' : 'nama ini sudah tercatat'; t.pakai = false; }
      else if (cocok.length > 1) t.ket = `ada ${cocok.length} undangan dengan nama ini, dicatat tanpa undangan`;
      lihat.add(kn); if (t.salah) t.pakai = false;
      return t;
    });
  }
  function kartuTempel() {
    const kunci = `dk-tempel:${a.id}`, simpanDraf = (v) => { try { v ? sessionStorage.setItem(kunci, v) : sessionStorage.removeItem(kunci); } catch {} };
    let draf = ''; try { draf = sessionStorage.getItem(kunci) || ''; } catch {}
    const isi = el('textarea', { id: 'buku-tempel', rows: 6, value: draf, placeholder: 'Tante Rina\t2\tAmplop\t200.000\nPak Budi\t1\tKado\t\tPanci', spellcheck: false, 'data-tanpa-draf': '' });   // drafnya disimpan sendiri per acara
    const hasil = el('div', { id: 'buku-pratinjau' }), st = el('p', { className: 'catatan', role: 'status' });
    const baca = el('button', { type: 'button', className: 'tombol', textContent: 'Periksa dulu' });
    isi.oninput = () => { simpanDraf(isi.value); hasil.replaceChildren(); st.textContent = ''; };
    baca.onclick = () => {
      tempel = bacaTempel(isi.value); st.textContent = '';
      if (!tempel.length) { hasil.replaceChildren(); st.textContent = 'Tempel dulu barisnya dari Excel.'; isi.focus(); return; }
      if (tempel.length > 500) { hasil.replaceChildren(); st.textContent = `Ada ${tempel.length} baris. Tempel paling banyak 500 baris sekali.`; return; }
      const simpan = el('button', { type: 'button', className: 'tombol utama' }), hitung = () => { const n = tempel.filter((t) => t.pakai).length; simpan.textContent = n ? `Simpan ${n} baris` : 'Tidak ada yang dipilih'; simpan.disabled = !n; };
      hasil.replaceChildren(el('ul', { className: 'daftar buku-periksa' }, tempel.map((t) => {
        const c = el('input', { type: 'checkbox', checked: t.pakai, disabled: !!t.salah }); c.onchange = () => { t.pakai = c.checked; hitung(); };
        const h = t.b.hadiah;
        return el('li', { className: t.salah ? 'bahaya' : '' }, el('label', { className: 'centang' }, c, el('span', {}, el('b', { textContent: t.nama || '(tanpa nama)' }),
          ` ${[`${t.b.pax} orang`, h && JENIS[h.jenis], h?.nominal && rp(h.nominal), h?.nomor, h?.catatan].filter(Boolean).join(' · ')}`, t.salah || t.ket ? el('small', { textContent: t.salah || t.ket }) : '')));
      })), simpan); hitung();
      simpan.onclick = async () => {
        simpan.disabled = baca.disabled = true; st.textContent = 'Menyimpan…';
        const kirim = tempel.filter((t) => t.pakai);
        try {
          const r = await rpc('gb_tempel', { p_event: a.id, p_baris: kirim.map((t) => t.b) });
          isi.value = ''; simpanDraf(''); hasil.replaceChildren(); tempel = []; st.textContent = `${r.tamu} tamu dan ${r.hadiah} hadiah masuk ke catatan.`;
          await selesai(st.textContent, () => (riwayat[0]?.aksi === 'tempel' && !riwayat[0].dikembalikan ? riwayat[0].id : null));
        } catch (e) { simpan.disabled = false; const m = salah(e), no = m.match(/^Baris (\d+): (.*)/); st.textContent = `Belum tersimpan. ${no ? `${kirim[no[1] - 1]?.nama || `Baris ${no[1]}`}: ${no[2]}` : m}`; }
        baca.disabled = false;
      };
    };
    return el('details', { className: 'kartu', id: 'buku-kertas' }, el('summary', { textContent: 'Masukkan catatan kertas dari Excel' }),
      el('p', { className: 'catatan', textContent: 'Urutan kolom: nama, jumlah orang, jenis hadiah, nominal, catatan. Salin dari Excel, tempel di sini.' }), el('label', {}, 'Baris dari Excel', isi), el('div', { className: 'tombol-baris' }, baca), hasil, st);
  }

  // ---------- 4. foto buku tamu ----------
  function kartuFoto() {
    const isi = el('div', { className: 'buku-foto' }), st = el('p', { className: 'catatan', role: 'status' });
    const kotak = el('details', { className: 'kartu', id: 'buku-foto' }, el('summary', { textContent: 'Sembunyikan foto atau ucapan' }), isi, st, el('a', { className: 'tombol', href: `#acara/${a.slug}/pantau`, textContent: 'Sembunyikan ucapan di tab Pantau' }));
    kotak.ontoggle = async () => {
      if (!kotak.open || isi.childElementCount) return;
      if (!foto.length) { st.textContent = 'Belum ada polaroid atau gambar dari tamu.'; return; }
      st.textContent = 'Membuka foto…';
      try { for (let i = 0; i < foto.length; i += 200) Object.assign(urls, (await D().api('/functions/v1/r2-sign', { method: 'POST', body: JSON.stringify({ mode: 'pemilik', slug: a.slug, files: foto.slice(i, i + 200).map((f) => f.r2_key) }) })).urls); st.textContent = ''; }
      catch (e) { st.textContent = `Fotonya belum bisa dibuka, tombolnya tetap bisa dipakai. ${salah(e)}`; }
      isi.replaceChildren(...foto.map((f) => {
        const t = el('button', { type: 'button', className: 'tombol kecil' }), fig = el('figure', {}, urls[f.r2_key] ? el('img', { src: urls[f.r2_key], alt: `${f.kind === 'gambar' ? 'Gambar' : 'Polaroid'} dari ${f.guest}`, width: 300, height: 400, loading: 'lazy' }) : '', el('figcaption', { textContent: f.guest }), t);
        const tanda = () => { fig.classList.toggle('redup', f.hidden); t.textContent = f.hidden ? 'Tampilkan lagi' : 'Sembunyikan'; t.setAttribute('aria-label', `${t.textContent} foto ${f.guest}`); };
        t.onclick = async () => {
          t.disabled = true;
          try { const r = await rest(`guestbook_entries?id=eq.${f.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ hidden: !f.hidden }) }); if (!r?.length) throw new Error('Akun ini tidak boleh mengubah foto.'); f.hidden = !f.hidden; st.textContent = f.hidden ? 'Foto disembunyikan dari buku.' : 'Foto tampil lagi di buku.'; }
          catch (e) { st.textContent = `Belum berubah. ${salah(e)}`; }
          t.disabled = false; tanda();
        };
        tanda(); return fig;
      }));
    };
    return kotak;
  }

  // ---------- 5. riwayat ----------
  const NAMA_KOLOM = { nama: 'nama', pax: 'jumlah orang', asal: 'asal', pihak: 'tamu dari', jenis: 'jenis', catatan: 'catatan', nominal: 'nominal', nomor: 'nomor', checkin_id: 'hadiah dari' };
  const kartuRiwayat = () => el('details', { className: 'kartu', id: 'buku-riwayat' }, el('summary', { textContent: 'Kembalikan yang diubah atau dihapus' }), el('ul', { className: 'daftar' }));
  function gambarRiwayat() {
    const ul = $('#buku-riwayat ul'); if (!ul) return;
    const nilai = (k, v) => (v == null || v === '' ? 'kosong' : k === 'nominal' ? rp(v) : k === 'checkin_id' ? nama(tamu.find((c) => c.id === v)) : JENIS[v] && k === 'jenis' ? JENIS[v] : String(v));
    ul.replaceChildren(...riwayat.map((r) => {
      const h = r.sebelum?.hadiah?.length || 0;
      const judul = r.aksi === 'tempel' ? `Tempelan Excel: ${r.sesudah.hadir.length} tamu, ${r.sesudah.hadiah.length} hadiah` : r.aksi === 'hapus' ? (r.jenis === 'hadir' ? `${r.nama || 'Tamu'} dihapus${h ? ` bersama ${h} hadiah` : ''}` : `Hadiah dari ${r.nama || 'tamu'} dihapus`) : `${r.jenis === 'hadiah' ? 'Hadiah dari ' : ''}${r.nama || 'Tamu'} diubah`;
      return el('li', {}, el('b', { textContent: judul }), r.aksi === 'ubah' ? el('div', { textContent: Object.keys(r.sesudah).map((k) => `${NAMA_KOLOM[k]}: ${nilai(k, r.sebelum[k])} menjadi ${nilai(k, r.sesudah[k])}`).join(', ') }) : '', el('span', { className: 'waktu', textContent: jam(r.dibuat) }),
        r.dikembalikan ? el('div', { className: 'catatan', textContent: 'Sudah dikembalikan' }) : el('div', { className: 'tombol-baris' }, el('button', { type: 'button', className: 'tombol kecil', textContent: r.aksi === 'tempel' ? 'Batalkan tempelan' : 'Kembalikan', 'aria-label': `Kembalikan: ${judul}`, onclick: (e) => kembalikan(r.id, e.target) })));
    }));
    if (!riwayat.length) ul.append(el('li', { className: 'catatan', textContent: 'Belum ada yang diubah.' }));
  }

  window.DK_BUKU = { muat, uang, baca: bacaTempel };
})();
