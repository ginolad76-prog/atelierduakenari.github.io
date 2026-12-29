// Halaman "Calon klien" di dasbor pemilik (#calon): dari formulir website / DM sampai jadi acara.
// Tahap baru → dibalas → penawaran → DP (atau batal + alasan), pengingat (belum dibalas 24 jam, penawaran 3 hari tanpa jawaban),
// cek tanggal bentrok dengan acara lain, balasan WA siap kirim per tahap, sumber klien + angka bulan ini, "Jadikan acara".
// Data: calon_klien (RLS: hanya pemilik), events, pesanan. Lihat produk/calon-klien/.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR;
  const rest = (p, opt) => D().api(`/rest/v1/${p}`, opt);
  const WITA = 'Asia/Makassar';
  const TAHAP = { baru: 'Baru', dibalas: 'Sudah dibalas', penawaran: 'Penawaran terkirim', dp: 'DP masuk', batal: 'Batal' };
  const SUMBER = { instagram: 'Instagram', tiktok: 'TikTok', google: 'Google', teman: 'Teman/keluarga', vendor: 'Vendor/WO', wa: 'WhatsApp langsung', lain: 'Lainnya' };
  const ALASAN = { harga: 'Harga', tanggal_penuh: 'Tanggal penuh', pilih_vendor_lain: 'Pilih vendor lain', acara_batal: 'Acaranya batal', tidak_membalas: 'Tidak membalas', lain: 'Lainnya' };
  const LAYANAN = { 'undangan-digital': 'Undangan', 'buku-tamu-digital': 'Buku tamu', 'ipadbooth-acara': 'Photobooth', 'qr-digicam': 'Kamera tamu', 'telepon-pesan-suara': 'Telepon pesan suara' };
  const tgl = (d) => (d ? new Date(`${String(d).slice(0, 10)}T12:00:00+08:00`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: WITA }) : 'tanggal belum pasti');
  const jamLalu = (t) => (Date.now() - new Date(t)) / 3600e3;
  const wa = (no, teks) => `https://wa.me/${encodeURIComponent(no)}?text=${encodeURIComponent(teks)}`;

  let calon = [], acara = [], pesanan = [], pengajak = [], hadiah = [], nKode = 0, saring = 'aktif';

  async function muat() {
    const w = $('#calon-isi');
    w.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat calon klien…' }));
    try {
      [calon, acara, pesanan] = await Promise.all([
        rest('calon_klien?select=*&order=dibuat.desc&limit=500'),
        rest('events?select=id,slug,status,config&status=neq.archived'),
        rest('pesanan?select=event_id,status,token,tanggal_acara,klien_nama,klien_wa').catch(() => []),
      ]);
      [hadiah, nKode] = await Promise.all([
        rest('ajak_hadiah?select=*&order=dibuat.desc').catch(() => []),
        rest('ajak_kode?select=event_id').then((x) => x.length).catch(() => 0),
      ]);
    } catch (e) {
      w.replaceChildren(el('p', { className: 'catatan', textContent: /calon_klien/.test(e.message) ? 'Fitur Calon Klien belum dipasang di database. Jalankan supabase/JALANKAN-DI-USAHA.sql terbaru.' : `Gagal memuat: ${e.message}` }));
      return;
    }
    // Acara pengajak (kode ajak teman) sering sudah diarsipkan, jadi diambil terpisah.
    const id = [...new Set(calon.map((c) => c.ajak_event).filter(Boolean))];
    pengajak = id.length ? await rest(`events?select=id,slug,config&id=in.(${id.join(',')})`).catch(() => []) : [];
    gambar();
  }
  const diajak = (c) => {
    if (!c.ajak_kode) return null;
    const a = pengajak.find((x) => x.id === c.ajak_event);
    return el('div', { className: 'catatan', textContent: a ? `Diajak klien ${(a.config?.names || []).join(' & ') || a.slug} (kode ${c.ajak_kode})` : `Kode teman ${c.ajak_kode} tidak dikenal` });
  };
  // Pengingat: yang menahan pemilik (dipakai juga di Beranda).
  const perluTindak = (c) => (c.tahap === 'baru' && jamLalu(c.dibuat) >= 24 ? `Belum dibalas ${Math.floor(jamLalu(c.dibuat))} jam`
    : c.tahap === 'baru' ? 'Baru masuk, belum dibalas'
    : c.tahap === 'penawaran' && c.penawaran && jamLalu(c.penawaran) >= 72 ? `Penawaran ${Math.floor(jamLalu(c.penawaran) / 24)} hari tanpa jawaban` : '');
  // Tanggal bentrok: acara lain di tanggal yang sama (kecuali acara milik calon ini).
  function bentrok(c) {
    if (!c.tanggal_acara) return [];
    return acara.filter((a) => a.id !== c.event_id && String(a.config?.date || '').slice(0, 10) === String(c.tanggal_acara).slice(0, 10))
      .map((a) => { const p = pesanan.find((x) => x.event_id === a.id); return `${(a.config?.names || []).join(' & ') || a.slug} (${p ? { ditahan: 'ditahan', terkunci: 'DP masuk', lunas: 'lunas', batal: 'batal' }[p.status] : a.status === 'live' ? 'live' : 'draf'})`; });
  }

  function balasan(c, jenis) {
    const p = c.event_id && pesanan.find((x) => x.event_id === c.event_id);
    const link = p ? new URL(`../pesanan/#t=${p.token}`, location.href).href : '';
    const lay = c.layanan.map((x) => LAYANAN[x] || x).join(', ') || 'layanan kami';
    return {
      salam: `Halo ${c.nama}, terima kasih sudah menghubungi Atelier Dua Kenari. Untuk acara ${tgl(c.tanggal_acara)}${c.lokasi ? ` di ${c.lokasi}` : ''}, tanggalnya ${bentrok(c).length ? 'perlu kami cek dulu' : 'masih tersedia'}. Boleh kami kirim pilihan paket untuk ${lay}?`,
      penawaran: `Halo ${c.nama}, berikut penawaran kami untuk acara ${tgl(c.tanggal_acara)}. Tanggal kami tahan untuk kalian setelah DP masuk. Kalau ada yang ingin disesuaikan, kabari kami ya.`,
      dp: `Halo ${c.nama}, supaya tanggal ${tgl(c.tanggal_acara)} terkunci untuk kalian, mohon DP-nya. Invoice, rekening, dan tempat kirim bukti transfer: ${link || '(buat pesanan dulu di tab Uang)'}`,
      h7: `Halo ${c.nama}, tinggal seminggu lagi menuju ${tgl(c.tanggal_acara)}. Boleh kami konfirmasi jam kami boleh masuk gedung, susunan acara, dan narahubung di lokasi?`,
      terimakasih: `Halo ${c.nama}, terima kasih sudah mempercayakan momen kalian ke Atelier Dua Kenari. Semoga bahagia selalu. Kalau berkenan, ceritakan pengalaman kalian di ulasan Google kami ya.`,
    }[jenis];
  }

  async function ubah(c, isi, tombol) {
    if (tombol) tombol.disabled = true;
    try { await rest(`calon_klien?id=eq.${c.id}`, { method: 'PATCH', body: JSON.stringify(isi) }); Object.assign(c, isi); gambar(); }
    catch (e) { alert(`Gagal: ${e.message}`); if (tombol) tombol.disabled = false; }
  }

  function kartu(c) {
    const tindak = perluTindak(c), bt = bentrok(c);
    const pilihBalas = el('select', { ariaLabel: 'Pilih pesan WhatsApp' },
      ...[['salam', 'Salam & cek tanggal'], ['penawaran', 'Kirim penawaran'], ['dp', 'Tagih DP'], ['h7', 'Konfirmasi H-7'], ['terimakasih', 'Terima kasih']]
        .map(([v, t]) => el('option', { value: v, textContent: t, selected: v === ({ baru: 'salam', dibalas: 'penawaran', penawaran: 'dp', dp: 'h7' }[c.tahap] || 'salam') })));
    const kirim = el('a', { className: 'tombol kecil utama', target: '_blank', rel: 'noopener', textContent: c.tahap === 'baru' ? 'Balas di WhatsApp' : 'Buka WhatsApp' });
    const segar = () => { kirim.href = wa(c.wa, balasan(c, pilihBalas.value)); };
    pilihBalas.onchange = segar; segar();
    kirim.onclick = () => {
      const v = pilihBalas.value, isi = {};
      if (c.tahap === 'baru') Object.assign(isi, { tahap: 'dibalas', dibalas: new Date().toISOString() });
      if (v === 'penawaran' && ['baru', 'dibalas'].includes(c.tahap)) Object.assign(isi, { tahap: 'penawaran', penawaran: new Date().toISOString() });
      if (Object.keys(isi).length) setTimeout(() => ubah(c, isi), 300);
    };
    const tombol = [], lain = [];
    if (c.event_id) {
      const a = acara.find((x) => x.id === c.event_id);
      if (a) tombol.push(el('a', { className: 'tombol kecil', href: `#acara/${a.slug}/uang`, textContent: 'Buka acara & tagihan' }));
    } else if (c.tahap !== 'batal') {
      const j = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Jadikan acara' });
      j.onclick = async () => {
        if (bt.length && !confirm(`Tanggal ini sudah ada: ${bt.join(', ')}. Tetap buat acara?`)) return;
        j.disabled = true;
        try { const slug = await rest('rpc/calon_jadikan', { method: 'POST', body: JSON.stringify({ p_calon: c.id }) }); await D().segarkanAcara?.(); location.hash = `#acara/${slug}/uang`; }
        catch (e) { alert(`Gagal: ${e.message}`); j.disabled = false; }
      };
      tombol.push(j);
    }
    if (c.tahap !== 'dp' && c.tahap !== 'batal') { const b = el('button', { type: 'button', className: 'tombol kecil', textContent: 'DP sudah masuk' }); b.onclick = () => ubah(c, { tahap: 'dp' }, b); lain.push(b); }
    if (c.tahap !== 'batal') {
      const alasan = el('select', { ariaLabel: 'Alasan batal' }, el('option', { value: '', textContent: 'Batal karena…' }), ...Object.entries(ALASAN).map(([v, t]) => el('option', { value: v, textContent: t })));
      alasan.onchange = () => { if (!alasan.value) return; if (confirm(`Tandai ${c.nama} batal (${ALASAN[alasan.value]})? Bisa diaktifkan lagi nanti.`)) ubah(c, { tahap: 'batal', alasan_batal: alasan.value }); else alasan.value = ''; };
      lain.push(alasan);
    } else { const b = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Aktifkan lagi' }); b.onclick = () => ubah(c, { tahap: 'dibalas', alasan_batal: null }, b); tombol.push(b); }
    const sumber = el('select', { ariaLabel: 'Sumber klien' }, ...Object.entries(SUMBER).map(([v, t]) => el('option', { value: v, textContent: t, selected: v === c.sumber })));
    sumber.onchange = () => ubah(c, { sumber: sumber.value });
    return el('li', { className: 'baris-tamu calon' },
      el('div', { className: 'calon-nama' }, el('b', { textContent: c.nama }), el('span', { className: 'label', textContent: `${TAHAP[c.tahap]}${c.tahap === 'batal' && c.alasan_batal ? ` · ${ALASAN[c.alasan_batal]}` : ''}` })),
      el('div', { className: 'catatan', textContent: [tgl(c.tanggal_acara), c.jenis_acara.replace('_', ' '), c.jumlah_tamu ? `${c.jumlah_tamu} tamu` : '', c.lokasi, `WA ${c.wa}`].filter(Boolean).join(' · ') }),
      c.layanan.length ? el('div', { className: 'catatan', textContent: `Minat: ${c.layanan.map((x) => LAYANAN[x] || x).join(', ')}` }) : null,
      c.pesan ? el('div', { className: 'catatan', textContent: `“${c.pesan}”` }) : null,
      diajak(c),
      bt.length ? el('div', { className: 'catatan galat-kecil', textContent: `Tanggal bentrok: sudah ada ${bt.join(', ')}. Cek jumlah alat & kru.` }) : null,
      tindak ? el('div', { className: `catatan${/jam|hari/.test(tindak) ? ' galat-kecil' : ''}`, textContent: tindak }) : null,
      el('div', { className: 'calon-balas' }, el('label', {}, 'Pesan', pilihBalas), kirim, tombol),
      el('details', { className: 'calon-lain' }, el('summary', { textContent: 'Tindakan lain' }), el('div', { className: 'tombol-baris' }, lain, el('label', { className: 'catatan' }, 'Tahu dari ', sumber))));
  }

  // Angka bulan ini: berapa yang tanya, jadi DP, dari mana, alasan batal terbanyak.
  function angka() {
    const bln = new Date().toLocaleDateString('sv-SE', { timeZone: WITA }).slice(0, 7);
    const ini = calon.filter((c) => new Date(c.dibuat).toLocaleDateString('sv-SE', { timeZone: WITA }).slice(0, 7) === bln);
    const per = (k, map) => Object.entries(ini.reduce((m, c) => (c[k] ? { ...m, [c[k]]: (m[c[k]] || 0) + 1 } : m), {})).sort((a, b) => b[1] - a[1]).map(([v, n]) => `${map[v] || v} ${n}`).join(' · ');
    const dp = ini.filter((c) => c.tahap === 'dp').length;
    return el('details', { className: 'kartu' }, el('summary', { textContent: `Bulan ini: ${ini.length} tanya, ${dp} jadi DP` }),
      el('p', { textContent: ini.length ? `${Math.round((dp / ini.length) * 100)}% yang bertanya jadi klien.` : 'Belum ada yang bertanya bulan ini.' }),
      per('sumber', SUMBER) ? el('p', { className: 'catatan', textContent: `Sumber: ${per('sumber', SUMBER)}` }) : null,
      ini.some((c) => c.alasan_batal) ? el('p', { className: 'catatan', textContent: `Alasan batal: ${per('alasan_batal', ALASAN)}` }) : null);
  }

  // Ajak teman: kode dibagikan → calon dari kode → DP (voucher terbit) → voucher dipakai; biaya promo = total potongan.
  function kartuAjak() {
    if (!nKode && !hadiah.length && !calon.some((c) => c.ajak_kode)) return null;
    const voucher = hadiah.filter((h) => h.jenis === 'voucher');
    const biaya = hadiah.filter((h) => h.dipakai).reduce((s, h) => s + Number(h.nilai || 0), 0);
    const namaTeman = (id) => calon.find((c) => c.id === id)?.nama || 'teman';
    const baris = (v) => {
      const k = pesanan.find((p) => p.event_id === v.pengajak_event);
      const status = v.dipakai ? `dipakai (potongan Rp${Number(v.nilai).toLocaleString('id-ID')})` : v.berlaku_sampai < new Date().toLocaleDateString('sv-SE', { timeZone: WITA }) ? 'lewat masa berlaku' : v.dikirim ? 'sudah dikirim' : 'BELUM dikirim';
      const li = el('li', {}, el('div', {}, el('b', { textContent: `${v.kode} · ${v.persen}%` }), ` untuk ${k?.klien_nama || 'pengajak'} (mengajak ${namaTeman(v.calon_id)}) · berlaku sampai ${tgl(v.berlaku_sampai)} · ${status}`));
      if (!v.dipakai && k?.klien_wa && window.DK_AGENDA) {
        const b = el('a', { className: 'tombol kecil', href: wa(k.klien_wa, window.DK_AGENDA.pesanVoucher(v, k.klien_nama, namaTeman(v.calon_id))), target: '_blank', rel: 'noopener', textContent: v.dikirim ? 'Kirim ulang via WA' : 'Kirim voucher via WA' });
        b.onclick = () => { rest(`ajak_hadiah?id=eq.${v.id}`, { method: 'PATCH', body: JSON.stringify({ dikirim: new Date().toISOString() }) }).catch(() => {}); };
        li.append(b);
      }
      return li;
    };
    return el('details', { className: 'kartu' }, el('summary', { textContent: `Ajak teman: ${calon.filter((c) => c.ajak_event).length} calon dari kode · ${voucher.length} jadi DP` }),
      el('p', { className: 'catatan', textContent: `${nKode} kode dibagikan · ${voucher.filter((v) => v.dipakai).length} voucher dipakai · biaya promo Rp${biaya.toLocaleString('id-ID')}` }),
      voucher.length ? el('ul', { className: 'daftar-voucher' }, ...voucher.map(baris)) : el('p', { className: 'catatan', textContent: 'Voucher terbit otomatis saat temannya membayar DP.' }));
  }

  function formTambah() {
    const f = el('form', { id: 'calon-form', className: 'kartu balas-form', hidden: true, ariaLabel: 'Calon klien baru' },
      el('p', { className: 'catatan', textContent: 'Untuk yang bertanya lewat DM atau telepon.' }),
      el('label', {}, 'Nama', el('input', { name: 'nama', required: true, maxLength: 80, autocomplete: 'off' })),
      el('label', {}, 'WhatsApp', el('input', { name: 'wa', required: true, inputMode: 'tel', placeholder: '0812…', autocomplete: 'off' })),
      el('label', {}, 'Tanggal acara (boleh kosong)', el('input', { name: 'tanggal', type: 'date' })),
      el('label', {}, 'Sumber', el('select', { name: 'sumber' }, ...Object.entries(SUMBER).map(([v, t]) => el('option', { value: v, textContent: t })))),
      el('p', { className: 'catatan galat-kecil', role: 'alert' }),
      el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Simpan calon klien' }));
    f.onsubmit = async (e) => {
      e.preventDefault();
      const x = Object.fromEntries(new FormData(f));
      let no = x.wa.replace(/\D/g, ''); if (no.startsWith('0')) no = `62${no.slice(1)}`;
      if (!/^[0-9]{8,15}$/.test(no)) { $('.galat-kecil', f).textContent = 'Nomor WhatsApp belum benar.'; return; }
      try { await rest('calon_klien?select=id', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ nama: x.nama.trim(), wa: no, tanggal_acara: x.tanggal || null, sumber: x.sumber }) }); await muat(); }
      catch (er) { $('.galat-kecil', f).textContent = `Gagal: ${er.message}`; }
    };
    const b = $('#calon-baru'), buka = (ya) => { f.hidden = !ya; b.setAttribute('aria-expanded', String(ya)); b.textContent = ya ? 'Tutup' : '+ Calon baru'; };
    b.onclick = () => { buka(f.hidden); if (!f.hidden) f.elements.nama.focus(); };
    buka(false);
    return f;
  }

  function gambar() {
    const daftar = calon.filter((c) => (saring === 'aktif' ? ['baru', 'dibalas', 'penawaran'].includes(c.tahap) : c.tahap === saring));
    const urut = daftar.sort((a, b) => (perluTindak(b) ? 1 : 0) - (perluTindak(a) ? 1 : 0));
    const pilih = el('div', { className: 'tombol-baris calon-saring', role: 'group', ariaLabel: 'Saring tahap' },
      ...[['aktif', 'Berjalan'], ['dp', 'DP masuk'], ['batal', 'Batal']].map(([v, t]) => {
        const b = el('button', { type: 'button', className: `tombol kecil${saring === v ? ' utama' : ''}`, textContent: `${t} (${calon.filter((c) => (v === 'aktif' ? ['baru', 'dibalas', 'penawaran'].includes(c.tahap) : c.tahap === v)).length})` });
        b.setAttribute('aria-pressed', String(saring === v)); b.onclick = () => { saring = v; gambar(); };
        return b;
      }));
    $('#calon-isi').replaceChildren(formTambah(), pilih,
      urut.length ? el('ul', { className: 'daftar' }, urut.map(kartu)) : saring === 'aktif' ? window.DK_KOSONG('jelas-surat', 'Belum ada calon klien', 'Yang mengisi formulir di website langsung muncul di sini.') : el('p', { className: 'catatan', textContent: saring === 'dp' ? 'Belum ada yang membayar DP.' : 'Tidak ada yang batal.' }),
      angka(), kartuAjak() || '');
  }

  // Beranda: jumlah calon klien yang perlu ditindak.
  async function beranda() {
    const t = $('#calon-hitung'); if (!t) return;
    try {
      const c = await rest('calon_klien?select=tahap,dibuat,penawaran&tahap=in.(baru,penawaran)');
      const n = c.filter(perluTindak).length;
      t.textContent = n ? String(n) : ''; t.hidden = !n; // angka di menu Calon
      if (n) t.setAttribute('aria-label', `${n} perlu dibalas`);
    } catch { t.hidden = true; }
  }
  window.DK_CALON = { muat, beranda };
})();
