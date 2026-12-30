// Dasbor #panduan: sakelar panduan kru, pesan pemilik per topik, siapa yang membaca, dan Kembalikan. Penjaganya di server (kru-acara/supabase/panduan.sql).
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e[k] = v; e.append(...kids.flat().filter((k) => k !== '' && k != null && k !== false)); return e; };
  const rpc = (f, isi = {}) => window.DK_DASBOR.api(`/rest/v1/rpc/${f}`, { method: 'POST', body: JSON.stringify(isi) });
  const kapan = (iso) => new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Makassar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const kabar = (t) => { const k = $('#panduan-kabar'); if (k) k.textContent = t; };
  const terbuka = new Set();

  async function kerja(tombol, f, isi, beres) {
    tombol.disabled = true;
    try { await rpc(f, isi); await muat(beres); return true; } catch (e) { tombol.disabled = false; kabar(`Belum tersimpan: ${e.message}`); return false; }
  }
  function topik(t) {
    const teks = el('textarea', { value: t.catatan, maxLength: 300, rows: 3, placeholder: 'Contoh: kunci gudang sekarang di laci depan.' });
    const simpan = el('button', { type: 'button', className: 'tombol utama', textContent: 'Simpan pesan', disabled: true });
    teks.oninput = () => { simpan.disabled = teks.value.trim() === t.catatan; };
    simpan.onclick = () => kerja(simpan, 'panduan_catat', { p_hal: t.hal, p_teks: teks.value }, 'Pesan tersimpan. Kru langsung melihatnya.');
    const kembali = (apa, nama, tanya) => { const b = el('button', { type: 'button', className: 'tombol', textContent: nama }); b.onclick = () => { if (confirm(tanya)) kerja(b, 'panduan_kembalikan', { p_hal: t.hal, p_apa: apa }, 'Sudah dikembalikan.'); }; return b; };
    const d = el('details', { className: 'panduan-topik', open: terbuka.has(t.hal) }, el('summary', {}, el('b', { textContent: t.judul }), el('small', { textContent: t.catatan ? `Pesanmu: ${t.catatan}` : 'Belum ada pesan' })),
      el('label', {}, 'Pesan kamu, tampil di langkah pertama', teks),
      el('div', { className: 'tombol-baris' }, simpan, t.catatan_lama != null && kembali('catatan', 'Pakai pesan sebelumnya', `Pakai lagi pesan sebelumnya?\n\n${t.catatan_lama || '(kosong)'}`),
        t.versi_lama != null && kembali('isi', 'Pakai gambar sebelumnya', `Pakai lagi gambar dan langkah "${t.judul}" yang sebelumnya? Kru langsung melihatnya.`)));
    d.ontoggle = () => { d.open ? terbuka.add(t.hal) : terbuka.delete(t.hal); };
    return d;
  }
  async function muat(pesan = '') {
    const w = $('#panduan-isi');
    if (!w.children.length) w.append(el('p', { className: 'catatan', textContent: 'Memuat panduan…' }));
    let d;
    try { d = await rpc('panduan_lihat'); } catch (e) {
      const belum = /could not find|does not exist/i.test(e.message);
      w.replaceChildren(el('div', { className: 'kartu' }, el('p', { textContent: belum ? 'Panduan kru belum dipasang di server.' : `Belum bisa dimuat: ${e.message}` }), !belum && el('button', { type: 'button', className: 'tombol', textContent: 'Coba lagi', onclick: () => muat() })));
      return;
    }
    const c = el('input', { type: 'checkbox', checked: d.nyala }); c.setAttribute('role', 'switch');
    c.onchange = async () => { if (!await kerja(c, 'panduan_sakelar', { p_nyala: c.checked }, c.checked ? 'Panduan terbuka untuk semua kru.' : 'Panduan tertutup untuk semua kru.')) c.checked = d.nyala; };
    w.replaceChildren(
      el('section', { className: 'kartu' }, el('label', { className: 'sakelar' }, el('img', { src: '../bersama/gambar/buku.webp', width: 56, height: 56, alt: '' }), el('span', {}, 'Panduan untuk kru', el('small', { textContent: d.nyala ? 'Terbuka dengan kode kru' : 'Tertutup, hanya kamu yang bisa melihat' })), c),
        el('p', { id: 'panduan-kabar', className: 'catatan', role: 'status', textContent: pesan }), el('a', { className: 'tombol', href: '../kru-acara/panduan.html', target: '_blank', textContent: 'Lihat seperti kru' }),
        el('p', { className: 'catatan', textContent: 'Menutup untuk satu orang: cabut kodenya di Cek Barang › Kru.' })),
      el('section', { className: 'kartu' }, el('h2', { textContent: 'Topik' }), d.topik.length ? d.topik.map(topik) : el('p', { className: 'catatan', textContent: 'Belum ada topik.' })),
      el('section', { className: 'kartu' }, el('h2', { textContent: 'Dibaca 7 hari ini' }), d.baca.length ? el('ul', { className: 'panduan-baca' }, d.baca.map((b) => el('li', {}, el('b', { textContent: b.nama }), el('span', { textContent: b.topik.join(', ') }), el('small', { textContent: `Terakhir ${kapan(b.terakhir)}` })))) : el('p', { className: 'catatan', textContent: 'Belum ada kru yang membaca.' })));
  }
  window.DK_PANDUAN = { muat };
})();
