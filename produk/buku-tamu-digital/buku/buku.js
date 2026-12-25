// Buku tamu digital: flipbook di layar + PDF siap cetak (window.print, A5).
// Ucapan diisi ke halaman sampai penuh (diukur di ukuran cetak asli), lalu lanjut ke halaman berikutnya.
(async () => {
  const $ = (s) => document.querySelector(s);
  const esc = BT.esc;
  let ev, pages = [], at = 0;

  if (!BT.key) {
    $('#loading').hidden = true; $('#login').hidden = false;
    try { await BT.event(); await BT.look(true); } catch {}
    $('#login').addEventListener('submit', (e) => {
      e.preventDefault();
      const k = $('#code').value.replace(/[^a-z0-9]/gi, '');
      if (k) location.search = new URLSearchParams({ e: BT.slug, k }).toString();
    });
    return;
  }
  try { ev = await BT.book(); await BT.look(true); }
  catch (e) {
    return BT.gagal(e, 'Bukunya belum bisa dibuka', 'Link-nya tidak lengkap atau salah. Buka lagi dari pesan WhatsApp kami.', 'Halo Dua Kenari, buku tamu kami tidak bisa dibuka.');
  }
  document.title = `Buku Tamu · ${BT.names()}`;
  $('#contoh').hidden = !ev.is_sample;

  const names = ev.names.filter(Boolean).map(esc);
  const date = ev.date ? BT.fmt(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  const place = (ev.schedule || []).slice(-1)[0]?.place || '';
  const book = $('#book');
  // Halaman harus benar-benar ter-layout (bukan display:none) supaya tinggi isinya bisa diukur.
  $('#viewer').hidden = false; $('#viewer').style.visibility = 'hidden';
  const page = (cls, html) => { const p = document.createElement('section'); p.className = `page ${cls}`; p.innerHTML = html; book.appendChild(p); return p; };

  // ---------- susun halaman ----------
  page('pg-cover', `
    <p class="k">Buku Tamu</p>
    <h1>${names[0] || ''}${names[1] ? `<span class="amp">&amp;</span>${names[1]}` : ''}</h1>
    <div class="rule"></div>
    <p class="d">${esc(date)}</p>`);
  page('pg-intro', `
    <h2>Ucapan &amp; doa</h2>
    <p class="big">${ev.wishes.length}</p>
    <p>ucapan dari keluarga, sahabat, dan tamu undangan<br>untuk ${names.join(' &amp; ')}.</p>
    ${place ? `<p class="muted">${esc(place)}${date ? `<br>${esc(date)}` : ''}</p>` : ''}`);

  const wishHtml = (w) => `<div class="wish"><p>${esc(w.text)}</p><b>${esc(w.name || 'Tamu undangan')}</b></div>`;
  let cur = null;
  const newWishPage = () => { cur = page('pg-wishes', `<p class="run">${names.join(' &amp; ')}</p><div class="fill"></div>`); return cur.querySelector('.fill'); };
  let fill = ev.wishes.length ? newWishPage() : null;
  for (const w of ev.wishes) {
    fill.insertAdjacentHTML('beforeend', wishHtml(w));
    if (fill.scrollHeight > fill.clientHeight + 1 && fill.children.length > 1) {
      fill.lastElementChild.remove();
      fill = newWishPage();
      fill.insertAdjacentHTML('beforeend', wishHtml(w));
    }
  }
  if (!ev.wishes.length) page('pg-intro', '<p class="muted">Belum ada ucapan.</p>');

  // Pesan suara (Telepon Pesan Suara) dan polaroid: tampil bila datanya sudah ada.
  // 170. Pesan suara dari Telepon Pesan Suara: daftar nama + satu QR ke kotak surat suara pengantin
  // (link diisi tim di events.config.guestbook.link_suara; file suara tetap privat di R2).
  // Format dari Telepon: produk/telepon-pesan-suara/pengantin/?e=<slug>&k=<kunci audio_new_listen_key>.
  // Boleh diisi link lengkap, atau cukup kuncinya saja di config.guestbook.kunci_suara (link dibuat di sini).
  const kunci = ev.guestbook?.kunci_suara;
  const link = ev.guestbook?.link_suara || (kunci ? new URL(`../../telepon-pesan-suara/pengantin/?e=${encodeURIComponent(BT.slug)}&k=${encodeURIComponent(kunci)}`, location.href).href : null);
  const voices = ev.voices || [];
  const dur = (d) => `${Math.floor(d / 60)}:${String(Math.round(d % 60)).padStart(2, '0')}`;
  if (voices.length) for (let i = 0; i < voices.length; i += 14)
    page('pg-media', `<h2>Pesan suara</h2>
      ${i === 0 && link ? `<div class="voice" style="margin-bottom:5mm">${BT.qr(link)}<span><b>Dengarkan semua pesan suara</b><br>Pindai dengan kamera HP</span></div>` : ''}
      <ol style="margin:0;padding-left:5mm;font-size:10pt;line-height:1.7">${voices.slice(i, i + 14).map((v) => `<li>${esc(v.name || 'Tamu undangan')} · ${dur(v.duration || 0)}</li>`).join('')}</ol>`);
  const photos = (ev.entries || []).filter((p) => p.url);
  if (photos.length) for (let i = 0; i < photos.length; i += 4)
    page('pg-media', `<h2>Polaroid &amp; gambar tamu</h2><div class="grid">${photos.slice(i, i + 4).map((p) => `<figure style="margin:0"><img src="${esc(p.url)}" alt="Foto ${esc(p.name)}" style="width:100%;aspect-ratio:3/4;object-fit:cover"><figcaption>${esc(p.name)}</figcaption></figure>`).join('')}</div>`);

  page('pg-closing', `
    <h2>Terima kasih</h2>
    <p>Setiap ucapan di buku ini adalah doa<br>yang ikut menemani perjalanan kalian.</p>
    <p class="credit"><span class="dk">dk</span> dibuat oleh dua kenari</p>`);

  pages = [...book.children];
  pages.forEach((p, i) => { if (i > 0 && !p.classList.contains('pg-closing')) p.insertAdjacentHTML('beforeend', `<span class="folio">${i + 1}</span>`); });

  // ---------- tampilan flipbook ----------
  $('#loading').hidden = true;
  $('#toolbar').hidden = false; $('#viewer').style.visibility = '';
  const two = () => innerWidth >= 900;
  // Mode dua halaman: sampul sendiri, lalu pasangan (2-3), (4-5), ... seperti buku sungguhan.
  const view = (i) => two() ? (i === 0 ? [0] : [i % 2 ? i : i - 1, i % 2 ? i + 1 : i].filter((x, k, a) => x < pages.length && a.indexOf(x) === k)) : [i];
  function show(i, dir = 0) {
    at = Math.max(0, Math.min(pages.length - 1, i));
    const vis = view(at);
    pages.forEach((p, k) => {
      p.hidden = !vis.includes(k);
      p.classList.remove('turn', 'back');
      if (dir && !p.hidden && !BT.reduce) { void p.offsetWidth; p.classList.add('turn'); if (dir < 0) p.classList.add('back'); }
    });
    $('#pos').textContent = vis.length > 1 ? `${vis[0] + 1}–${vis[1] + 1} / ${pages.length}` : `${vis[0] + 1} / ${pages.length}`;
    $('#prev').disabled = vis[0] === 0;
    $('#next').disabled = vis[vis.length - 1] >= pages.length - 1;
    fit();
  }
  function fit() {
    const first = pages[view(at)[0]], pw = first.offsetWidth, ph = first.offsetHeight, cols = view(at).length;
    const availW = innerWidth - 32, availH = innerHeight - $('#toolbar').offsetHeight - $('#pdf-hint').offsetHeight - 64;
    const s = Math.min(1.4, availW / (pw * cols), availH / ph);
    const sp = $('#spread');
    sp.style.transform = `scale(${s})`;
    sp.style.width = `${pw * cols * s}px`; sp.style.height = `${ph * s}px`;
  }
  const step = (d) => { const vis = view(at); show(d > 0 ? vis[vis.length - 1] + 1 : vis[0] - 1, d); };
  $('#prev').onclick = () => step(-1);
  $('#next').onclick = () => step(1);
  addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); });
  let x0 = null;
  $('#viewer').addEventListener('pointerdown', (e) => { x0 = e.clientX; });
  $('#viewer').addEventListener('pointerup', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 50) step(e.clientX < x0 ? 1 : -1); x0 = null; });
  addEventListener('resize', () => show(at));

  // Nama file PDF bawaan Chrome = judul halaman. "buku-tamu" = nama yang dipakai halaman Serah Terima.
  $('#pdf').onclick = () => { $('#pdf-hint').hidden = false; fit(); const t = document.title; document.title = 'buku-tamu'; setTimeout(() => { print(); document.title = t; }, 50); };
  // Saat dicetak semua halaman harus tampil, lalu kembali ke tampilan flipbook.
  addEventListener('beforeprint', () => pages.forEach((p) => { p.hidden = false; }));
  addEventListener('afterprint', () => show(at));
  show(0);
})();
