// Tab "Kru" di dasbor pemilik: brief acara, penugasan kru (tenaga lepas / karyawan Koi) dengan peran + honor, status jawaban & absen,
// tandai honor dibayar, dan untung bersih acara. Data: kru_brief, kru_tugas, cb_kru (RLS: hanya pemilik). Lihat produk/kru-acara/.
// Kru sendiri memakai produk/kru-acara/ dengan kode kru (sama dengan kode Cek Barang).
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const D = () => window.DK_DASBOR;
  const rest = (p, opt) => D().api(`/rest/v1/${p}`, opt);
  const WITA = 'Asia/Makassar';
  const PERAN = { booth: 'Operator booth', buku_tamu: 'Buku tamu', checkin: 'Check-in tamu', digicam: 'QR Digicam / foto', telepon: 'Telepon pesan suara', koordinator: 'Koordinator lapangan', lain: 'Lain-lain' };
  const rupiah = (n) => `Rp${Number(n || 0).toLocaleString('id-ID')}`;
  const angka = (v) => { const n = parseInt(String(v || '').replace(/\D/g, ''), 10); return Number.isFinite(n) ? n : null; };
  const nomorWa = (v) => { let d = String(v || '').replace(/\D/g, ''); if (d.startsWith('0')) d = `62${d.slice(1)}`; return /^[0-9]{8,15}$/.test(d) ? d : null; };
  const jam = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: WITA });
  const hariIni = () => new Date().toLocaleDateString('sv-SE', { timeZone: WITA });
  const selisihHari = (d) => Math.round((new Date(d) - new Date(hariIni())) / 86400000);
  const jarakTeks = (m) => (m == null ? 'lokasi tidak terbaca' : m <= 300 ? 'di lokasi' : `jauh ${m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1).replace('.', ',')} km`}`);
  const honorBawaan = () => { try { return JSON.parse(localStorage.getItem('dk-kru-honor')) || {}; } catch { return {}; } };
  // Titik dari link Google Maps (…/@-0.50,117.15,… atau ?q=-0.50,117.15). Link pendek (maps.app.goo.gl) tidak berisi titik: pakai tombol lokasi.
  const titikDariLink = (u) => { const m = String(u || '').match(/(?:@|[?&](?:q|query|ll)=)(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/); return m ? [+m[1], +m[2]] : null; };

  let a = null, brief = null, tugas = [], kru = [], tas = [], persiapan = [];

  async function muatData() {
    [tugas, kru, tas, [brief = null]] = await Promise.all([
      rest(`kru_tugas?event_id=eq.${a.id}&select=*&order=dibuat.asc`),
      rest('cb_kru?select=id,nama,aktif,asal,wa&order=nama.asc'),
      rest('cb_tas?arsip=eq.false&select=id,nama&order=urut.asc,nama.asc'),
      rest(`kru_brief?event_id=eq.${a.id}&select=*`),
    ]);
    persiapan = await rest(`persiapan?event_id=eq.${a.id}&select=*&order=h.asc,judul.asc`).catch(() => []);
  }
  const orang = (id) => kru.find((k) => k.id === id) || { nama: '(kru dihapus)' };
  const tanggalAcara = () => (/^\d{4}-\d{2}-\d{2}/.test(a.config?.date || '') ? a.config.date.slice(0, 10) : null);

  async function muat(acara) {
    a = acara;
    const wadah = $('#kru-acara');
    wadah.replaceChildren(el('p', { className: 'catatan', textContent: 'Memuat kru…' }));
    try { await muatData(); } catch (err) {
      wadah.replaceChildren(el('p', { className: 'catatan', textContent: /kru_|cb_kru/.test(err.message) ? 'Fitur Kru Acara belum dipasang di database. Jalankan supabase/JALANKAN-DI-USAHA.sql terbaru.' : `Gagal memuat kru: ${err.message}` }));
      return;
    }
    gambar();
  }

  function gambar() {
    const wadah = $('#kru-acara');
    if (!tanggalAcara()) { wadah.replaceChildren(el('p', { className: 'catatan', textContent: 'Isi tanggal acara dulu di tab "Atur acara", lalu kembali ke sini.' })); return; }
    wadah.replaceChildren(kartuKru(), kartuPersiapan(), kartuBrief(), kartuUntung()); // kru dulu: tugas paling sering
  }

  // ---------- Daftar kru ----------
  function statusTugas(t) {
    const h = selisihHari(tanggalAcara());
    if (t.status === 'batal') return ['Dibatalkan', ''];
    if (t.status === 'ditolak') return ['Menolak', 'bahaya'];
    if (t.status === 'ditawarkan') return h <= 3 ? [`Belum menjawab · H-${Math.max(h, 0)}`, 'bahaya'] : ['Ditawarkan', ''];
    if (t.sampai) return [`Sampai ${jam(t.sampai_hp || t.sampai)} · ${t.sampai_oleh === 'pemilik' ? 'dicatat pemilik' : jarakTeks(t.jarak)}`, 'ok'];
    if (h === 0 && brief?.kumpul) {
      const [j, m] = brief.kumpul.split(':').map(Number);
      const sekarang = new Date().toLocaleTimeString('en-GB', { timeZone: WITA, hour: '2-digit', minute: '2-digit' }).split(':').map(Number);
      if (sekarang[0] * 60 + sekarang[1] > j * 60 + m + 15) return ['Belum sampai', 'bahaya'];
    }
    return ['Diterima', 'ok'];
  }
  const linkKru = () => new URL('../kru-acara/', location.href).href;
  function pesanTawaran(t) {
    const tgl = new Date(`${tanggalAcara()}T12:00:00+08:00`).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: WITA });
    return `Halo ${orang(t.kru_id).nama}, ada tawaran acara Dua Kenari:\n${tgl}${brief?.tempat ? ` · ${brief.tempat}` : ''}\nPeran: ${PERAN[t.peran]}\nHonor: ${rupiah(t.honor)}\n\nJawab (Terima/Tolak) di:\n${linkKru()}\nMasuk dengan kode kru kamu (sama dengan kode Cek Barang).`;
  }
  async function ubahTugas(t, isi, tombol) {
    if (tombol) tombol.disabled = true;
    try { await rest(`kru_tugas?id=eq.${t.id}`, { method: 'PATCH', body: JSON.stringify(isi) }); await muatData(); gambar(); }
    catch (err) { if (tombol) tombol.disabled = false; alert(`Gagal menyimpan: ${err.message}`); }
  }
  function barisTugas(t) {
    const k = orang(t.kru_id), [teks, jenis] = statusTugas(t);
    const tombol = [];
    if (t.status === 'ditawarkan' || t.status === 'ditolak') {
      const wa = nomorWa(k.wa);
      tombol.push(el('a', { className: 'tombol kecil utama', target: '_blank', rel: 'noopener', textContent: t.status === 'ditolak' ? 'Tawarkan lagi lewat WA' : 'Kirim tawaran lewat WA', href: `https://wa.me/${wa || ''}?text=${encodeURIComponent(pesanTawaran(t))}`,
        onclick: () => { if (t.status === 'ditolak') ubahTugas(t, { status: 'ditawarkan', dijawab: null }); } }));
    }
    if (t.status === 'diterima' && !t.sampai && selisihHari(tanggalAcara()) <= 1) {
      const b = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Catat hadir (HP kru mati)' });
      b.onclick = () => ubahTugas(t, { sampai: new Date().toISOString(), sampai_oleh: 'pemilik' }, b);
      tombol.push(b);
    }
    if (t.status === 'diterima' && !t.dibayar) {
      for (const cara of ['tunai', 'transfer']) {
        const b = el('button', { type: 'button', className: 'tombol kecil', textContent: `Sudah dibayar ${cara}` });
        b.onclick = () => { if (confirm(`Tandai honor ${k.nama} ${rupiah(t.honor)} sudah dibayar ${cara}?`)) ubahTugas(t, { dibayar: new Date().toISOString(), bayar_cara: cara }, b); };
        tombol.push(b);
      }
    }
    if (t.dibayar) {
      const b = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Batalkan tanda dibayar' });
      b.onclick = () => { if (confirm('Batalkan tanda dibayar?')) ubahTugas(t, { dibayar: null, bayar_cara: null }, b); };
      tombol.push(b);
    }
    if (t.status !== 'batal' && !t.dibayar) {
      const b = el('button', { type: 'button', className: 'tombol kecil bahaya', textContent: 'Batalkan tugas' });
      b.onclick = () => { if (confirm(`Batalkan tugas ${k.nama}? Acara ini langsung hilang dari HP-nya.`)) ubahTugas(t, { status: 'batal' }, b); };
      tombol.push(b);
    }
    return el('li', { className: 'baris-tamu' },
      el('div', {}, el('b', { textContent: k.nama }), k.asal === 'koi' ? el('span', { className: 'label', textContent: ' Karyawan Koi' }) : null,
        el('span', { className: 'waktu', textContent: ` · ${PERAN[t.peran]} · ${rupiah(t.honor)}` })),
      el('div', { className: `catatan${jenis === 'bahaya' ? ' galat-kecil' : ''}`, textContent: `${teks}${t.dibayar ? ` · dibayar ${t.bayar_cara || ''} ${new Date(t.dibayar).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}` : ''}` }),
      k.asal === 'koi' && t.status !== 'batal' ? el('div', { className: 'catatan', textContent: 'Cek jadwal shift Koi tanggal ini supaya tidak bentrok.' }) : null,
      t.laporan_waktu ? el('div', { className: `catatan${t.alat_ok ? '' : ' galat-kecil'}`, textContent: `Laporan selesai ${jam(t.laporan_waktu)}: ${t.alat_ok ? 'semua alat kembali ke tas' : 'ADA ALAT KURANG/RUSAK'}${t.laporan ? ` · “${t.laporan}”` : ''}` }) : null,
      k.wa ? null : el('div', { className: 'catatan', textContent: 'Belum ada nomor WA: tombol WA membuka WhatsApp tanpa penerima.' }),
      tombol.length ? el('div', { className: 'tombol-baris' }, tombol) : null);
  }
  function kartuKru() {
    const aktif = tugas.filter((t) => t.status !== 'batal'), batal = tugas.filter((t) => t.status === 'batal');
    const daftar = aktif.length ? el('ul', { className: 'daftar' }, aktif.map(barisTugas)) : el('p', { className: 'catatan', textContent: 'Belum ada kru untuk acara ini.' });
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Kru acara ini' }), daftar,
      batal.length ? el('details', {}, el('summary', { textContent: `${batal.length} tugas dibatalkan` }), el('ul', { className: 'daftar' }, batal.map(barisTugas))) : null,
      formTambah(), el('p', { className: 'catatan' }, 'Link untuk kru: ', el('a', { href: linkKru(), target: '_blank', textContent: linkKru() })));
  }

  function formTambah() {
    const pilihOrang = el('select', { name: 'kru', required: true },
      el('option', { value: '', textContent: 'Pilih orang…' }),
      kru.filter((k) => k.aktif).map((k) => el('option', { value: k.id, textContent: `${k.nama}${k.asal === 'koi' ? ' (karyawan Koi)' : ''}` })),
      el('option', { value: 'baru', textContent: '+ Orang baru…' }));
    const namaBaru = el('input', { name: 'nama', maxLength: 40, placeholder: 'Nama orang baru…' });
    const asal = el('select', { name: 'asal' }, el('option', { value: 'lepas', textContent: 'Tenaga lepas' }), el('option', { value: 'koi', textContent: 'Karyawan Koi' }));
    const wa = el('input', { name: 'wa', type: 'tel', placeholder: '08…' });
    const blokBaru = el('div', { hidden: true }, el('div', { className: 'dua' }, el('label', {}, 'Nama', namaBaru), el('label', {}, 'Asal', asal)), el('label', {}, 'Nomor WhatsApp (opsional)', wa));
    const peran = el('select', { name: 'peran' }, Object.entries(PERAN).map(([v, t]) => el('option', { value: v, textContent: t })));
    const honor = el('input', { name: 'honor', inputMode: 'numeric', required: true, placeholder: 'contoh 150000…' });
    const isiHonor = () => { const h = honorBawaan()[peran.value]; if (h != null) honor.value = h; };
    peran.onchange = isiHonor; isiHonor();
    pilihOrang.onchange = () => { blokBaru.hidden = pilihOrang.value !== 'baru'; namaBaru.required = !blokBaru.hidden; };
    const pesan = el('p', { className: 'catatan', role: 'status' });
    const kirim = el('button', { type: 'submit', className: 'tombol utama', textContent: 'Tambahkan ke acara' });
    const f = el('form', { className: 'balas-form' }, el('h3', { textContent: 'Tambah kru' }), el('label', {}, 'Orang', pilihOrang), blokBaru,
      el('div', { className: 'dua' }, el('label', {}, 'Peran', peran), el('label', {}, 'Honor (Rp)', honor)), kirim, pesan);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const h = angka(honor.value);
      if (h == null || h > 50000000) { pesan.textContent = 'Honor harus angka rupiah, contoh 150000.'; honor.focus(); return; }
      kirim.disabled = true; pesan.textContent = 'Menyimpan…';
      try {
        let id = pilihOrang.value, kodeBaru = null;
        if (id === 'baru') {
          const n = namaBaru.value.trim();
          if (!n) throw new Error('Nama orang baru belum diisi.');
          kodeBaru = await rest('rpc/cb_kru_baru', { method: 'POST', body: JSON.stringify({ p_nama: n }) });
          const [baru] = await rest(`cb_kru?nama=eq.${encodeURIComponent(n)}&select=id&order=dibuat.desc&limit=1`);
          id = baru.id;
          await rest(`cb_kru?id=eq.${id}`, { method: 'PATCH', body: JSON.stringify({ asal: asal.value, wa: nomorWa(wa.value) }) });
        }
        await rest('kru_tugas', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ event_id: a.id, kru_id: id, peran: peran.value, honor: h }) });
        try { localStorage.setItem('dk-kru-honor', JSON.stringify({ ...honorBawaan(), [peran.value]: h })); } catch {}
        await muatData(); gambar();
        if (kodeBaru) alert(`Kode kru untuk ${namaBaru.value.trim()}: ${kodeBaru}\n\nKode ini hanya tampil sekali. Kirim ke orangnya lewat WA (jangan di grup). Kode yang sama dipakai untuk Cek Barang.`);
      } catch (err) {
        kirim.disabled = false;
        pesan.textContent = /duplicate|unique/i.test(err.message) ? 'Orang ini sudah punya peran yang sama di acara ini.' : `Gagal: ${err.message}`;
      }
    };
    return f;
  }

  // ---------- Brief ----------
  function kartuBrief() {
    const b = brief || {};
    const inp = (name, label, at = {}) => el('label', {}, label, el('input', { name, value: b[name] ?? '', ...at }));
    const lat = el('input', { name: 'lat', type: 'hidden', value: b.lat ?? '' }), lng = el('input', { name: 'lng', type: 'hidden', value: b.lng ?? '' });
    const titik = el('p', { className: 'catatan', textContent: b.lat != null ? 'Titik lokasi tersimpan: absen kru dihitung jaraknya.' : 'Belum ada titik lokasi: absen tetap tercatat, tanpa jarak.' });
    const ambil = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Pakai lokasi HP saya (saat di gedung)' });
    ambil.onclick = () => {
      if (!navigator.geolocation) { titik.textContent = 'HP ini tidak bisa membaca lokasi.'; return; }
      titik.textContent = 'Membaca lokasi…';
      navigator.geolocation.getCurrentPosition((p) => { lat.value = p.coords.latitude.toFixed(6); lng.value = p.coords.longitude.toFixed(6); titik.textContent = 'Titik lokasi diambil. Tekan Simpan brief.'; },
        () => { titik.textContent = 'Lokasi tidak terbaca. Izinkan lokasi atau tempel link Google Maps yang panjang.'; }, { enableHighAccuracy: true, timeout: 10000 });
    };
    const pilihTas = tas.length ? el('fieldset', {}, el('legend', { textContent: 'Tas alat yang dibawa (dari Cek Barang)' }),
      tas.map((s) => el('label', { className: 'centang' }, el('input', { type: 'checkbox', name: 'tas', value: s.id, checked: (b.tas || []).includes(s.id) }), ` ${s.nama}`)))
      : el('p', { className: 'catatan', textContent: 'Belum ada tas di Cek Barang.' });
    const pesan = el('p', { className: 'catatan', role: 'status' });
    const simpan = el('button', { type: 'submit', className: 'tombol utama', textContent: 'Simpan brief' });
    const f = el('form', { className: 'balas-form' },
      inp('tempat', 'Tempat (gedung, kota)', { maxLength: 120 }),
      inp('peta', 'Link Google Maps', { type: 'url', placeholder: 'https://…', maxLength: 500 }), ambil, titik, lat, lng,
      el('div', { className: 'dua' }, inp('kumpul', 'Jam kumpul (WITA)', { type: 'time', value: (b.kumpul || '').slice(0, 5) }), inp('pakaian', 'Pakaian', { maxLength: 120 })),
      el('div', { className: 'dua' }, inp('pj_nama', 'Penanggung jawab', { maxLength: 40 }), inp('pj_wa', 'WA penanggung jawab', { type: 'tel' })),
      el('fieldset', {}, el('legend', { textContent: 'Lini masa hari H (WITA)' }),
        el('div', { className: 'dua' }, inp('jam_masuk', 'Boleh masuk gedung', { type: 'time', value: (b.jam_masuk || '').slice(0, 5) }), inp('jam_mulai', 'Acara mulai (alat siap)', { type: 'time', value: (b.jam_mulai || '').slice(0, 5) })),
        inp('jam_bongkar', 'Mulai bongkar', { type: 'time', value: (b.jam_bongkar || '').slice(0, 5) })),
      el('fieldset', {}, el('legend', { textContent: 'Cek lokasi' }),
        inp('colokan', 'Colokan listrik', { maxLength: 120, placeholder: 'Contoh: 2 colokan dekat panggung, bawa terminal 5 m…' }),
        el('label', {}, 'Sinyal internet', el('select', { name: 'sinyal' }, el('option', { value: '', textContent: 'Belum dicek' }),
          ...[['bagus', 'Bagus'], ['lemah', 'Lemah (bawa MiFi)'], ['tidak_ada', 'Tidak ada (mode tanpa sinyal)']].map(([v, t]) => el('option', { value: v, textContent: t, selected: b.sinyal === v })))),
        inp('posisi', 'Posisi meja / alat', { maxLength: 200, placeholder: 'Contoh: kiri pintu masuk, dekat meja penerima tamu…' })),
      el('label', {}, 'Catatan untuk kru', el('textarea', { name: 'catatan', maxLength: 500, rows: 3, value: b.catatan || '' })),
      pilihTas, simpan, pesan);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const d = new FormData(f), peta = String(d.get('peta') || '').trim();
      if (peta && !/^https:\/\/\S+$/.test(peta)) { pesan.textContent = 'Link peta harus diawali https://'; return; }
      const dariLink = titikDariLink(peta);
      const isi = { event_id: a.id, tempat: String(d.get('tempat')).trim(), peta, kumpul: d.get('kumpul') || null, pakaian: String(d.get('pakaian')).trim(),
        pj_nama: String(d.get('pj_nama')).trim(), pj_wa: nomorWa(d.get('pj_wa')), catatan: String(d.get('catatan')).trim(), tas: d.getAll('tas'),
        jam_masuk: d.get('jam_masuk') || null, jam_mulai: d.get('jam_mulai') || null, jam_bongkar: d.get('jam_bongkar') || null,
        colokan: String(d.get('colokan')).trim(), sinyal: d.get('sinyal') || null, posisi: String(d.get('posisi')).trim(),
        lat: lat.value !== '' ? +lat.value : dariLink ? dariLink[0] : null, lng: lng.value !== '' ? +lng.value : dariLink ? dariLink[1] : null, diubah: new Date().toISOString() };
      if (String(d.get('pj_wa') || '').trim() && !isi.pj_wa) { pesan.textContent = 'Nomor WA penanggung jawab tidak dikenali.'; return; }
      simpan.disabled = true; pesan.textContent = 'Menyimpan…';
      try { await rest('kru_brief?on_conflict=event_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify(isi) }); await muatData(); gambar(); }
      catch (err) { simpan.disabled = false; pesan.textContent = `Gagal menyimpan: ${err.message}`; }
    };
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Brief untuk kru' }),
      el('p', { className: 'catatan', textContent: 'Kru melihat brief ini mulai sehari sebelum acara sampai sehari sesudahnya. Nama klien dan data tamu tidak pernah terlihat oleh kru sebelum itu.' }), f);
  }

  // ---------- Persiapan (checklist H-30 … H+7 dari paket) ----------
  function kartuPersiapan() {
    const h = selisihHari(tanggalAcara());
    const label = (n) => (n === 0 ? 'Hari H' : n < 0 ? `H${n}` : `H+${n}`);
    const isi = el('button', { type: 'button', className: 'tombol kecil utama', textContent: persiapan.length ? 'Tambah item dari paket terbaru' : 'Buat checklist dari paket acara' });
    isi.onclick = async () => { isi.disabled = true; try { await rest('rpc/persiapan_isi', { method: 'POST', body: JSON.stringify({ p_event: a.id }) }); await muatData(); gambar(); } catch (e) { alert(e.message); isi.disabled = false; } };
    const belum = persiapan.filter((p) => !p.selesai), telat = belum.filter((p) => h <= -p.h);
    const baris = (p) => {
      const cb = el('input', { type: 'checkbox', checked: !!p.selesai });
      cb.onchange = async () => {
        cb.disabled = true;
        try { await rest(`persiapan?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ selesai: cb.checked ? new Date().toISOString() : null }) }); p.selesai = cb.checked ? new Date().toISOString() : null; gambar(); }
        catch (e) { cb.checked = !cb.checked; cb.disabled = false; alert(e.message); }
      };
      const lewat = !p.selesai && h <= -p.h;
      return el('li', {}, el('label', { className: `centang${lewat ? ' galat-kecil' : ''}` }, cb, ` ${label(p.h)} · ${p.judul}${lewat ? ' (sudah waktunya)' : ''}`));
    };
    return el('details', { className: 'kartu', open: telat.length > 0 || !persiapan.length },
      el('summary', { textContent: `Persiapan acara: ${persiapan.length - belum.length}/${persiapan.length} selesai${telat.length ? ` · ${telat.length} sudah waktunya` : ''}` }),
      persiapan.length ? el('ul', { className: 'daftar' }, persiapan.map(baris)) : el('p', { className: 'catatan', textContent: 'Checklist H-30 sampai H+7 dibuat dari layanan di paket acara (Atur acara).' }),
      el('div', { className: 'tombol-baris' }, isi),
      el('p', { className: 'catatan' }, 'Lembar "kalau ada masalah" untuk kru: ', el('a', { href: '../kru-acara/rusak.html', target: '_blank', textContent: 'buka' })));
  }

  // ---------- Untung ----------
  function kartuUntung() {
    const ikut = tugas.filter((t) => t.status === 'diterima'), honor = ikut.reduce((s, t) => s + t.honor, 0), dibayar = ikut.filter((t) => t.dibayar);
    const nilai = brief?.nilai_acara, lain = brief?.biaya_lain || 0;
    const nilaiInp = el('input', { name: 'nilai', inputMode: 'numeric', value: nilai ?? '', placeholder: 'harga paket ke klien…' }), lainInp = el('input', { name: 'lain', inputMode: 'numeric', value: lain || '' });
    const pesan = el('p', { className: 'catatan', role: 'status' });
    const simpan = el('button', { type: 'submit', className: 'tombol kecil utama', textContent: 'Simpan angka' });
    const f = el('form', { className: 'balas-form' }, el('div', { className: 'dua' }, el('label', {}, 'Nilai acara (Rp)', nilaiInp), el('label', {}, 'Biaya lain (Rp)', lainInp)), simpan, pesan);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const n = nilaiInp.value.trim() ? angka(nilaiInp.value) : null, l = angka(lainInp.value) || 0;
      simpan.disabled = true;
      try { await rest('kru_brief?on_conflict=event_id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=representation' }, body: JSON.stringify({ event_id: a.id, nilai_acara: n, biaya_lain: l }) }); await muatData(); gambar(); }
      catch (err) { simpan.disabled = false; pesan.textContent = `Gagal menyimpan: ${err.message}`; }
    };
    const baris = (k, v, kelas = '') => [el('span', { textContent: k }), el('span', { className: kelas, textContent: v })];
    return el('section', { className: 'kartu' }, el('h2', { textContent: 'Untung acara ini' }),
      el('div', { className: 'uang' },
        baris('Nilai acara', nilai != null ? rupiah(nilai) : 'belum diisi'),
        baris(`Honor kru (${ikut.length} orang)`, `− ${rupiah(honor)}`),
        baris('Biaya lain', `− ${rupiah(lain)}`),
        baris('Bersih', nilai != null ? rupiah(nilai - honor - lain) : '—', 'bersih')),
      el('p', { className: 'catatan', textContent: `Honor dibayar: ${dibayar.length} dari ${ikut.length} orang (${rupiah(dibayar.reduce((s, t) => s + t.honor, 0))}). Angka ini hanya terlihat oleh pemilik.` }), f);
  }

  window.DK_KRU = { muat };
})();
