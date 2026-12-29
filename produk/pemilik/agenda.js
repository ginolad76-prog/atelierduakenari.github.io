// Agenda (Beranda) + Kalender acara (#kalender) di dasbor pemilik.
// Agenda: item checklist persiapan yang jatuh tempo ≤ 7 hari (termasuk sesudah acara: minta ulasan H+3, serah terima H+7,
// tawaran lanjutan H+14), dengan centang langsung dan tombol WA ke klien untuk ulasan & tawaran.
// Kalender: acara per bulan + status uang (ditahan/terkunci/lunas), untuk melihat tanggal kosong saat calon klien bertanya.
// Data: persiapan, events, pesanan (RLS: hanya pemilik). Lihat produk/kru-acara (persiapan_isi) dan produk/pesanan.
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const rest = (p, opt) => window.DK_DASBOR.api(`/rest/v1/${p}`, opt);
  const WITA = 'Asia/Makassar';
  const hariIni = () => new Date().toLocaleDateString('en-CA', { timeZone: WITA });               // YYYY-MM-DD
  const tglAcara = (a) => (/^\d{4}-\d{2}-\d{2}/.test(a.config?.date || '') ? a.config.date.slice(0, 10) : null);
  const tambahHari = (ymd, n) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const selisih = (ymd) => Math.round((new Date(`${ymd}T12:00:00Z`) - new Date(`${hariIni()}T12:00:00Z`)) / 864e5);
  const nama = (a) => (a.config?.names || []).filter(Boolean).join(' & ') || a.slug;
  const label = (n) => (n === 0 ? 'Hari H' : n < 0 ? `H${n}` : `H+${n}`);
  const tglPendek = (ymd) => new Date(`${ymd}T12:00:00Z`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const wa = (no, teks) => `https://wa.me/${encodeURIComponent(no)}?text=${encodeURIComponent(teks)}`;
  const UANG = { ditahan: 'menunggu DP', terkunci: 'DP masuk', lunas: 'lunas', batal: 'batal' };

  // Pesan WA untuk item sesudah acara (pemilik membaca dulu sebelum menekan kirim di WhatsApp).
  function pesanWA(p, a, klien) {
    const sapa = `Halo ${klien.klien_nama || 'Kak'},`;
    if (/^Minta ulasan/.test(p.judul)) return `${sapa} terima kasih sudah mempercayakan acara ${nama(a)} ke Atelier Dua Kenari.\n\nBoleh minta 1–2 kalimat kesan tentang layanan kami? Cukup balas pesan ini. Kalau berkenan, kesannya kami tampilkan sebagai testimoni (nama boleh disamarkan).`;
    if (/^Tawarkan lanjutan/.test(p.judul)) return `${sapa} semoga kenangan acara ${nama(a)} masih terasa hangat.\n\nKalau mau, kami bisa bantu:\n• cetak album foto tamu\n• Piringan: lagu & pesan suara di piringan kenangan\n• perpanjang masa simpan hasil digital\n\nBalas saja pesan ini, nanti kami kirim pilihannya.${kodeAjak[a.id] ? `\n\nPunya teman atau saudara yang akan menikah? Bagikan kode ${kodeAjak[a.id]} atau tautan ini:\n${new URL(`../../website/?kode=${kodeAjak[a.id]}#kontak`, location.href).href}` : ''}`;
    return '';
  }

  const kodeAjak = {};                                                                           // event_id → kode ajak teman
  // Pesan WA voucher untuk pengajak (dipakai juga di halaman Calon klien).
  function pesanVoucher(v, pengajak, teman) {
    const s = new Date(`${v.berlaku_sampai}T12:00:00Z`).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
    return `Halo ${pengajak || 'Kak'}, terima kasih sudah mengajak ${teman || 'teman'} ke Atelier Dua Kenari.\n\nIni voucher ${v.persen}% untuk booking Kenari berikutnya:\n${v.kode}\nBerlaku sampai ${s}. Boleh dipakai keluarga juga, cukup sebutkan kodenya saat pesan.`;
  }
  async function beranda() {
    const w = $('#agenda'); if (!w) return;
    try {
      const [item, acara, pesanan, voucher, calon, [atur] = [], kuesioner] = await Promise.all([
        rest('persiapan?selesai=is.null&select=id,event_id,h,judul&limit=2000'),
        rest('events?select=id,slug,status,config&status=neq.archived'),
        rest('pesanan?select=id,event_id,klien_nama,klien_wa,status,token,tanggal_acara').catch(() => []),
        rest('ajak_hadiah?jenis=eq.voucher&dikirim=is.null&dipakai=is.null&select=id,kode,persen,berlaku_sampai,pengajak_event,calon_id').catch(() => []),
        rest('calon_klien?ajak_event=not.is.null&select=id,nama').catch(() => []),
        rest('uang_aturan?select=kuesioner_aktif').catch(() => []),
        rest('kuesioner?select=pesanan_id').catch(() => []),
      ]);
      const daftar = [];
      for (const v of voucher) {                                                                     // voucher baru terbit: kirim ke pengajak
        const k = pesanan.find((x) => x.event_id === v.pengajak_event), teman = calon.find((c) => c.id === v.calon_id)?.nama;
        const li = el('li', { className: 'agenda-item' }, el('div', {},
          el('b', { textContent: `Voucher ajak teman ${v.persen}% untuk ${k?.klien_nama || 'pengajak'} belum dikirim` }),
          el('span', { className: 'catatan', textContent: `${teman || 'temannya'} sudah DP · kode ${v.kode}` })));
        if (k?.klien_wa) {
          const b = el('a', { className: 'tombol kecil utama', href: wa(k.klien_wa, pesanVoucher(v, k.klien_nama, teman)), target: '_blank', rel: 'noopener', textContent: 'Kirim voucher via WA' });
          b.onclick = () => { rest(`ajak_hadiah?id=eq.${v.id}`, { method: 'PATCH', body: JSON.stringify({ dikirim: new Date().toISOString() }) }).then(() => li.classList.add('beres')).catch(() => {}); };
          li.lastChild.append(b);
        } else li.lastChild.append(el('span', { className: 'catatan galat-kecil', textContent: 'Belum ada nomor WA pengajak, kirim lewat chat biasa.' }));
        daftar.push({ sisa: -1000, li });
      }
      if (atur?.kuesioner_aktif) for (const k of pesanan) {                                        // data acara klien belum diisi (H-14 … H-3)
        const sisa = k.status === 'batal' ? 99 : selisih(String(k.tanggal_acara).slice(0, 10));
        if (sisa > 14 || sisa < 3 || kuesioner.some((x) => x.pesanan_id === k.id)) continue;
        const a = acara.find((x) => x.id === k.event_id);
        const li = el('li', { className: 'agenda-item' }, el('div', {},
          el('b', { textContent: `Data acara ${k.klien_nama} belum diisi klien` }),
          el('span', { className: 'catatan', textContent: `acara ${sisa} hari lagi` })));
        const link = new URL(`../pesanan/#t=${k.token}`, location.href).href;
        if (k.klien_wa) li.lastChild.append(el('a', { className: 'tombol kecil utama', href: wa(k.klien_wa, `Halo ${k.klien_nama}, supaya kru kami datang tepat waktu dan membawa alat yang pas, mohon isi data acara (tempat, jam, narahubung) di tautan ini. Isinya cuma beberapa menit:\n${link}\n\nTerima kasih. Atelier Dua Kenari`), target: '_blank', rel: 'noopener', textContent: 'Minta isi via WA' }));
        else if (a) li.lastChild.append(el('a', { className: 'tombol kecil', href: `#acara/${a.slug}/uang`, textContent: 'Buka pesanan' }));
        daftar.push({ sisa: sisa - 0.5, li });
      }
      for (const p of item) {
        const a = acara.find((x) => x.id === p.event_id), t = a && tglAcara(a); if (!t) continue;
        const k = pesanan.find((x) => x.event_id === a.id);
        if (k?.status === 'batal') continue;
        const jatuh = tambahHari(t, p.h), sisa = selisih(jatuh);
        if (sisa > 7) continue;
        daftar.push({ p, a, k, sisa, jatuh });
      }
      daftar.sort((x, y) => x.sisa - y.sisa);
      // Kode ajak teman untuk WA tawaran lanjutan (dibuat sekali per acara, sebelum tombol WA digambar).
      await Promise.all(daftar.filter((x) => x.p && /^Tawarkan lanjutan/.test(x.p.judul) && x.k?.klien_wa && !kodeAjak[x.a.id])
        .map((x) => rest('rpc/ajak_kode_buat', { method: 'POST', body: JSON.stringify({ p_event: x.a.id }) }).then((kd) => { kodeAjak[x.a.id] = kd; }).catch(() => {})));
      for (const x of daftar) if (!x.li) x.li = baris(x.p, x.a, x.k, x.sisa, x.jatuh);
      daftar.sort((x, y) => x.sisa - y.sisa);
      w.replaceChildren(...daftar.slice(0, 30).map((x) => x.li));
      $('#agenda-kosong').hidden = daftar.length > 0;
      $('#agenda-lebih').hidden = daftar.length <= 30;
      $('#agenda-lebih').textContent = `+${daftar.length - 30} item lain: buka tab Kru tiap acara.`;
    } catch (e) {
      w.replaceChildren();
      $('#agenda-kosong').hidden = false;
      $('#agenda-kosong').textContent = /persiapan/.test(e.message) ? 'Checklist persiapan belum dipasang di database.' : `Agenda gagal dimuat: ${e.message}`;
    }
  }

  function baris(p, a, k, sisa, jatuh) {
    const cb = el('input', { type: 'checkbox' });
    const teks = `${label(p.h)} · ${p.judul}`;
    cb.setAttribute('aria-label', `Tandai selesai: ${nama(a)}, ${teks}`);
    const li = el('li', { className: 'agenda-item' });
    cb.onchange = async () => {
      cb.disabled = true;
      try { await rest(`persiapan?id=eq.${p.id}`, { method: 'PATCH', body: JSON.stringify({ selesai: new Date().toISOString() }) }); li.classList.add('beres'); }
      catch (e) { cb.checked = false; cb.disabled = false; alert(`Gagal menyimpan: ${e.message}`); }
    };
    const kapan = sisa < 0 ? `lewat ${-sisa} hari` : sisa === 0 ? 'hari ini' : `${tglPendek(jatuh)} · ${sisa} hari lagi`;
    const pesan = k?.klien_wa ? pesanWA(p, a, k) : '';
    li.append(cb, el('div', {},
      el('a', { href: `#acara/${a.slug}/kru`, textContent: `${nama(a)} · ${teks}` }),
      el('span', { className: `catatan${sisa < 0 ? ' galat-kecil' : ''}`, textContent: `${kapan}` }),
      pesan ? el('a', { className: 'tombol kecil', href: wa(k.klien_wa, pesan), target: '_blank', rel: 'noopener', textContent: 'Kirim WA ke klien' }) : ''));
    return li;
  }

  // ---------- Kalender ----------
  let bulan = hariIni().slice(0, 7), data = null;
  async function kalender() {
    const w = $('#kalender-isi');
    if (!data) {
      w.replaceChildren(el('p', { className: 'catatan', role: 'status', textContent: 'Memuat kalender…' }));
      try {
        const [acara, pesanan] = await Promise.all([
          rest('events?select=id,slug,status,config&status=neq.archived'),
          rest('pesanan?select=event_id,status').catch(() => []),
        ]);
        data = { acara: acara.filter((a) => !a.config?.uji && tglAcara(a)), pesanan };
      } catch (e) { w.replaceChildren(el('p', { className: 'catatan', textContent: `Gagal memuat: ${e.message}` })); return; }
    }
    gambar();
  }
  function gambar() {
    const [y, m] = bulan.split('-').map(Number);
    const awal = new Date(Date.UTC(y, m - 1, 1)), jml = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const geser = (awal.getUTCDay() + 6) % 7;                                                    // Senin di kolom pertama
    const judul = awal.toLocaleDateString('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const pindah = (n) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); bulan = d.toISOString().slice(0, 7); gambar(); };
    const ini = data.acara.filter((a) => tglAcara(a).startsWith(bulan)).sort((p, q) => tglAcara(p).localeCompare(tglAcara(q)));
    const uang = (a) => data.pesanan.find((p) => p.event_id === a.id)?.status;
    const sel = [];
    for (let i = 0; i < geser; i++) sel.push(el('li', { className: 'kal-kosong', ariaHidden: 'true' }));
    for (let d = 1; d <= jml; d++) {
      const ymd = `${bulan}-${String(d).padStart(2, '0')}`, ada = ini.filter((a) => tglAcara(a) === ymd);
      const li = el('li', { className: `kal-hari${ymd === hariIni() ? ' kal-ini' : ''}${ada.length ? ' kal-isi' : ''}` }, el('span', { className: 'kal-angka', textContent: d }),
        ...ada.slice(0, 2).map((a) => el('span', { className: `kal-titik ${a.config?.is_sample ? 'contoh' : uang(a) || a.status}`, textContent: nama(a) })),
        ada.length > 2 ? el('span', { className: 'kal-lagi', textContent: `+${ada.length - 2}` }) : '');
      li.setAttribute('aria-label', `${d} ${judul}: ${ada.length ? ada.map(nama).join(', ') : 'kosong'}`);
      sel.push(li);
    }
    const kembali = el('button', { type: 'button', className: 'tombol kecil', textContent: '‹ Bulan lalu' }); kembali.onclick = () => pindah(-1);
    const maju = el('button', { type: 'button', className: 'tombol kecil', textContent: 'Bulan depan ›' }); maju.onclick = () => pindah(1);
    $('#kalender-isi').replaceChildren(
      el('div', { className: 'kal-kepala' }, kembali, el('h2', { textContent: judul, ariaLive: 'polite' }), maju),
      el('ol', { className: 'kal-hari-nama', ariaHidden: 'true' }, ...['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((h) => el('li', { textContent: h }))),
      el('ol', { className: 'kal-grid' }, ...sel),
      ini.length ? el('h2', { textContent: `${ini.length} acara bulan ini` }) : window.DK_KOSONG('jelas-kalender', `${judul} masih kosong`, 'Acara muncul di sini begitu tanggalnya diisi.'),
      el('ul', { className: 'daftar-acara' }, ...ini.map((a) => el('li', {}, el('a', { href: `#acara/${a.slug}/uang` },
        el('b', { textContent: nama(a) }),
        el('span', { className: 'meta', textContent: `${tglPendek(tglAcara(a))} · ${a.config?.is_sample ? 'contoh' : a.status === 'live' ? 'live' : 'draf'} · ${UANG[uang(a)] || 'belum ada pesanan'}` }))))));
  }
  window.DK_AGENDA = { beranda, kalender, pesanVoucher, segarkan: () => { data = null; } };
})();
