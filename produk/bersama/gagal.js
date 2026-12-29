/* Layar gagal bersama. Pakai: DK_GAGAL(wadah, { judul, ket, ulang: true, wa: 'teks chat', ke: [['teks tombol', 'alamat']] }). Butuh gagal.css (dan huruf/huruf.css).
   ulang = tombol muat ulang (atau fungsi untuk mencoba tanpa memuat ulang halaman); ke = tautan ke halaman lain; taman = bunga dan sepasang kenari di dasar layar (hanya bila halaman belum bertema acara); rumah = Rumah Kenari memenuhi layar (pengganti taman, untuk halaman yang isinya hanya kartu ini); gambar = lukisan layanan itu sendiri (relatif ke bersama/); wa = tombol WhatsApp atelier, hanya untuk halaman pengantin/klien (tamu diarahkan ke kru). */
(() => {
  const AKAR = new URL('.', document.currentScript.src).href;
  const el = (t, a, isi = '') => Object.assign(document.createElement(t), a, { textContent: isi });
  window.DK_GAGAL = (wadah, { judul, ket, ulang, wa, ke = [], taman, rumah, gambar = 'gagal.webp' }) => {
    const k = el('section', { className: 'dk-gagal' }), t = el('div', {});
    k.setAttribute('role', 'alert');
    k.append(el('img', { src: AKAR + gambar, alt: '', width: 900, height: 473 }), el('h1', {}, judul), el('p', {}, ket));
    if (ulang) t.append(el('button', { type: 'button', onclick: typeof ulang === 'function' ? ulang : () => location.reload() }, 'Coba lagi'));
    if (wa) t.append(el('a', { href: `https://wa.me/6285609299888?text=${encodeURIComponent(wa)}`, target: '_blank', rel: 'noopener' }, 'Tanya lewat WhatsApp'));
    for (const [teks, href] of ke) t.append(el('a', { href }, teks));
    if (t.children.length) k.append(t);
    wadah.replaceChildren(k);
    if (wa && window.DK_SITUS) DK_SITUS.kontak();
    else if (wa) { const s = el('script', { src: `${AKAR}situs.js` }); s.dataset.tempat = 'wa'; document.head.append(s); } // nomor WhatsApp yang diganti pemilik di dasbor
    const polos = ['polos', undefined].includes(document.documentElement.dataset.motif);
    document.documentElement.classList.toggle('dk-taman', !!taman && polos);
    document.documentElement.classList.toggle('dk-rumah', !!rumah && polos);
  };
})();
