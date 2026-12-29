/* Isi website yang diubah pemilik dari dasbor (Akun > Website). Dipanggil situs.js sesudah data terbit atau draf dimuat.
   Yang tidak diubah tetap memakai tulisan di index.html. Hanya textContent; gambar baru dipasang sesudah benar-benar termuat. Daftar kolom: ../isian.json */
window.DK_ISIAN = (isian) => {
  const semua = (jenis, k) => document.querySelectorAll(`[data-${jenis}="${CSS.escape(k)}"]`), rp = (n) => `Rp${n.toLocaleString('id-ID')}`;
  for (const [k, v] of Object.entries(isian)) {
    for (const e of semua('isi', k)) {
      if (e.tagName === 'H1') { const i = v.trimEnd().lastIndexOf(' ') + 1; e.replaceChildren(v.slice(0, i), Object.assign(document.createElement('em'), { textContent: v.slice(i) })); continue; } // kata terakhir miring emas
      if (k.endsWith('.nama')) { const a = e.closest('.pc').querySelector('[data-wa]'); a.href = a.href.replace(encodeURIComponent(e.textContent), encodeURIComponent(v)); }
      e.textContent = v;
    }
    for (const e of semua('harga', k)) e.replaceChildren(rp(v[0]), ...(v[1] > v[0] ? [Object.assign(document.createElement('span'), { textContent: '–' }), document.createElement('wbr'), rp(v[1])] : []));
    for (const e of semua('daftar', k)) {
      e.replaceChildren(...v.map((x) => Object.assign(document.createElement('li'), { textContent: x })));
      e.parentElement.querySelector('summary').textContent = `Lihat ${v.length} isi paket ini`;
    }
    for (const e of semua('gambar', k)) {
      const g = new Image(); g.src = `${window.UNDANGAN_CONFIG?.SUPABASE_URL}/storage/v1/object/public/undangan/${v}`;
      g.onload = () => { e.src = g.src; e.width = g.naturalWidth; e.height = g.naturalHeight; if (e.alt) e.alt = ''; e.parentElement.querySelectorAll('.nm, i').forEach((x) => x.remove()); }; // nama contoh dan nyala lilin hanya pas di gambar bawaan
    }
  }
  if (isian['kontak.instagram']) document.querySelectorAll('a[href*="instagram.com/"]').forEach((a) => { a.href = `https://instagram.com/${isian['kontak.instagram']}`; a.textContent = `Instagram @${isian['kontak.instagram']}`; });
};
