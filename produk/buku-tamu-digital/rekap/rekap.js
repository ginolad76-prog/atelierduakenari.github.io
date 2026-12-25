// Rekap Meja Penerima Tamu untuk pengantin (kode moderasi ?k=): siapa datang, berapa orang, hadiah apa.
// Unduh CSV (Excel/Google Sheets) dan Cetak/PDF berupa daftar centang untuk ucapan terima kasih.
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev, data, urut = 'waktu';
  try { ev = await BT.event(); await BT.look(true); }
  catch (e) { return BT.gagal(e, 'Acaranya tidak ditemukan', 'Buka lagi link yang kami kirim lewat WhatsApp.', 'Halo Dua Kenari, link rekap tamu kami tidak bisa dibuka.'); }
  if (!BT.paket().meja) return BT.blocked('Belum termasuk paket', 'Paket acara ini belum termasuk Meja Penerima Tamu.', 'Halo Dua Kenari, link rekap tamu kami tidak bisa dibuka.');
  $('#loading').hidden = true;
  $('#contoh').hidden = !ev.is_sample;
  document.title = `Rekap Tamu & Hadiah · ${BT.names()}`;

  const login = (m) => {
    $('#login').hidden = false; $('#code').value = BT.key || '';
    if (m) { $('#login-err').textContent = m; $('#login-err').hidden = false; }
    $('#login').onsubmit = (e) => {
      e.preventDefault();
      const k = $('#code').value.replace(/[^a-z0-9]/gi, '');
      if (k) location.search = new URLSearchParams({ e: BT.slug, k, ...(new URLSearchParams(location.search).get('demo') ? { demo: '1' } : {}) }).toString();
    };
  };
  if (!BT.key) return login();
  try { data = await BT.meja.rekap(); }
  catch (e) { return login(/Kode/.test(e.message) ? 'Kode moderasi salah.' : 'Belum bisa terhubung. Periksa sinyal lalu coba lagi.'); }
  $('#names').textContent = BT.names();
  $('#main').hidden = false;

  const JENIS = { amplop: 'Amplop', kado: 'Kado', transfer: 'Transfer', lainnya: 'Lainnya' };
  const ASAL = { keluarga: 'Keluarga', kantor: 'Kantor', teman: 'Teman', lainnya: 'Lainnya' };
  const rp = (n) => `Rp ${Number(n).toLocaleString('id-ID')}`;
  const jam = (iso) => BT.fmt(iso, { hour: '2-digit', minute: '2-digit' });
  const PIHAK = { pria: 'Pihak pria', wanita: 'Pihak wanita', keluarga: 'Keluarga', teman: 'Teman' };
  const ket = (t) => [t.undangan ? 'Undangan' : t.izin ? 'Diizinkan tuan rumah' : 'Tanpa undangan', PIHAK[t.pihak], ASAL[t.asal] || t.grup, t.pos ? `Pos ${t.pos}` : null, jam(t.at)].filter(Boolean).join(' · ');
  const hadiahTeks = (h) => [h.nomor, JENIS[h.jenis], h.catatan, data.catat_nominal && h.nominal != null ? rp(h.nominal) : null].filter(Boolean).join(' · ');

  // ---------- ringkasan ----------
  const T = data.tamu, H = T.flatMap((t) => t.hadiah);
  const per = (j) => H.filter((h) => h.jenis === j).length;
  const sum = [['Tamu', T.length], ['Orang', T.reduce((a, t) => a + (t.pax || 1), 0)], ['Hadiah', H.length],
    ...Object.keys(JENIS).filter(per).map((j) => [JENIS[j], per(j)])];
  if (data.catat_nominal) { const tot = H.reduce((a, h) => a + (h.nominal || 0), 0); if (tot) sum.push(['Total nominal', rp(tot)]); }
  $('#sum').innerHTML = sum.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');

  // ---------- daftar ----------
  function daftar() {
    const q = $('#cari').value.trim().toLowerCase();
    const l = T.filter((t) => !q || t.nama.toLowerCase().includes(q))
      .sort(urut === 'nama' ? (a, b) => a.nama.localeCompare(b.nama, 'id') : (a, b) => a.at.localeCompare(b.at));
    $('#list').innerHTML = l.map((t) => `<li class="rk-row">
      <div class="rk-head"><p class="rk-nama">${BT.esc(t.nama)}</p><span class="rk-meta">${t.pax || 1} orang · ${BT.esc(ket(t))}</span></div>
      ${t.hadiah.length ? `<ul class="rk-gifts">${t.hadiah.map((h) => `<li class="rk-gift">
        ${h.url ? `<button type="button" class="bt-foto-kecil" data-foto="${BT.esc(h.url)}" aria-label="Perbesar foto"><img src="${BT.esc(h.url)}" alt="Foto ${BT.esc(JENIS[h.jenis].toLowerCase())} dari ${BT.esc(t.nama)}" loading="lazy"></button>` : ''}
        <span>${h.nomor ? `<b class="rk-nomor">${BT.esc(h.nomor)}</b> ` : ''}<span class="rk-jenis">${JENIS[h.jenis]}</span>${h.catatan ? ` · ${BT.esc(h.catatan)}` : ''}${data.catat_nominal && h.nominal != null ? ` · ${rp(h.nominal)}` : ''}</span></li>`).join('')}</ul>`
        : '<p class="rk-none">Tanpa hadiah tercatat</p>'}
    </li>`).join('') || `<li class="muted">${T.length ? 'Nama tidak ditemukan.' : 'Belum ada tamu tercatat di meja penerima tamu.'}</li>`;
    $('#print tbody').innerHTML = l.map((t) => `<tr><td>${BT.esc(t.nama)}<br><small>${BT.esc(ket(t))}</small></td><td>${t.pax || 1}</td>
      <td>${t.hadiah.map((h) => BT.esc(hadiahTeks(h))).join('<br>') || '–'}</td><td class="ck">☐</td></tr>`).join('');
  }
  $('#cari').addEventListener('input', daftar);
  document.querySelectorAll('[data-urut]').forEach((b) => { b.onclick = () => {
    urut = b.dataset.urut; document.querySelectorAll('[data-urut]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); daftar();
  }; });
  daftar();

  // ---------- CSV: satu baris per hadiah (tamu tanpa hadiah tetap satu baris) ----------
  $('#csv').onclick = () => {
    const sel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* Excel runs a name typed as =FORMULA(...) */ return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const kepala = ['Nama', 'Undangan', 'Pihak', 'Asal/Grup', 'Jumlah orang', 'Jam datang', 'Pos', 'Nomor stempel', 'Jenis hadiah', 'Catatan', ...(data.catat_nominal ? ['Nominal'] : []), 'Perangkat'];
    const baris = T.flatMap((t) => (t.hadiah.length ? t.hadiah : [null]).map((h) => [t.nama, t.undangan ? 'ya' : t.izin ? 'diizinkan tuan rumah' : 'tidak', PIHAK[t.pihak] || '', ASAL[t.asal] || t.grup || '', t.pax || 1,
      BT.fmt(t.at, { dateStyle: 'short', timeStyle: 'short' }), t.pos || '', h?.nomor || '', h ? JENIS[h.jenis] : '', h?.catatan || '', ...(data.catat_nominal ? [h?.nominal ?? ''] : []), t.perangkat || '']));
    const csv = '﻿' + [kepala, ...baris].map((r) => r.map(sel).join(',')).join('\r\n');   // BOM: Excel membaca huruf Indonesia dengan benar
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: `tamu-hadiah-${BT.slug}.csv` });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('#pdf').onclick = () => print();
})();
