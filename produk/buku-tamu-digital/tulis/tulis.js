// Formulir ucapan di HP tamu (dari QR di layar TV / meja tamu).
// ?kiosk=1 untuk tablet di meja tamu: nama tidak diingat, formulir kosong lagi setelah 6 detik.
// Tanpa sinyal: ucapan disimpan di HP (antrean IndexedDB) dan dikirim otomatis begitu online.
(async () => {
  const $ = (s) => document.querySelector(s);
  const kiosk = new URLSearchParams(location.search).has('kiosk');
  const QK = `gb-queue:${BT.slug}`, NK = 'gb-name';
  let ev, L, terakhir = null;

  try {
    ev = await BT.event();
    L = await BT.look(true);
    if (!BT.paket().aktif) return BT.blocked('Buku tamunya belum aktif', 'Tanyakan ke penerima tamu di meja depan.');
  } catch (e) {
    return BT.gagal(e, 'Buku tamu ini tidak ditemukan', 'Pindai lagi QR di meja tamu atau di layar TV.');
  }
  document.title = `Ucapan untuk ${BT.names()}`;
  $('meta[name="theme-color"]').content = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#111';
  $('#names').textContent = BT.names();
  // 19. Dua bahasa: tombol ID/EN bila acara memakai "id+en"; satu bahasa = langsung dipakai.
  const langs = BT.bahasa();
  if (langs.length === 1 && langs[0] !== BT.lang) BT.setLang(langs[0]);
  if (langs.length > 1) {
    $('#lang').hidden = false;
    const mark = () => document.querySelectorAll('[data-l]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.l === BT.lang));
    document.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => { BT.setLang(b.dataset.l); mark(); setKind(kind); }));
    mark();
  }
  BT.translate();
  $('#minta-hapus').href = BT.url('hapus');
  if (kiosk) BT.kiosk();   // tablet meja tamu
  $('#contoh').hidden = !ev.is_sample;
  if (!kiosk) $('#name').value = ev.guest_name || BT.ingat.nama || BT.store.get(NK, ''); // invitation link, then what other doors remembered
  $('#loading').hidden = true; $('#main').hidden = false;

  const ta = $('#text'), err = $('#err'), btn = $('#send');
  // Dua jenis pesan: ucapan (tampil di TV, 280 huruf) atau kapsul waktu (dikunci 1 tahun, 1000 huruf).
  let kind = 'wish';
  const MAX = { wish: 280, capsule: 1000 };
  const capsuleDate = () => { const d = new Date(ev.date || Date.now()); d.setFullYear(d.getFullYear() + 1); return BT.fmt(d.toISOString(), { day: 'numeric', month: 'long', year: 'numeric' }); };
  $('#capsule-date').textContent = capsuleDate();
  const kapsul = BT.paket().kapsul && !BT.mati('kapsul'), duaJenis = kapsul && !BT.mati('ucapan');   // kapsul waktu = tambahan berbayar
  if (BT.mati('ucapan') && !kapsul) { $('#main').hidden = true; return BT.blocked('Ucapan sedang ditutup', 'Kalian belum bisa menulis ucapan sekarang. Coba buka lagi nanti.'); }
  if (BT.mati('ucapan')) kind = 'capsule';
  document.querySelector('.seg-tabs').hidden = !duaJenis;
  const setKind = (k) => {
    kind = k;
    document.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === k));
    $('#capsule-note').hidden = k !== 'capsule'; $('#lead').hidden = k === 'capsule';   // kapsul tidak muncul di layar acara
    $('#anon-wrap').hidden = k === 'capsule';
    $('#text-label').textContent = BT.T(k === 'capsule' ? 'Pesan untuk dibuka 1 tahun lagi' : 'Ucapan');
    ta.maxLength = MAX[k]; ta.rows = k === 'capsule' ? 6 : 4;
    btn.textContent = BT.T(k === 'capsule' ? 'Kunci di kapsul waktu' : 'Kirim ucapan');
    left();
  };
  document.querySelectorAll('[data-kind]').forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
  const left = () => { $('#left').textContent = MAX[kind] - ta.value.length; $('#left-wrap').classList.toggle('low', ta.value.length > MAX[kind] - 30); };
  ta.addEventListener('input', left);
  setKind(kind);   // pasang label & tombol sesuai bahasa yang dipilih

  const show = (msg) => { err.textContent = msg; err.hidden = !msg; };
  const offline = (e) => !navigator.onLine || e instanceof TypeError; // fetch gagal karena jaringan = TypeError

  $('#form').addEventListener('submit', async (e) => {
    e.preventDefault(); show('');
    const b = { name: $('#name').value.trim(), text: ta.value.trim(), anon: $('#anon').checked, trap: $('#web').value };
    if (!b.name) { show(BT.T('Tulis nama dulu.')); $('#name').focus(); return; }
    if (b.text.length < 2) { show(BT.T('Tulis ucapan dulu.')); ta.focus(); return; }
    btn.disabled = true; const label = btn.textContent; btn.textContent = BT.T('Mengirim…');
    terakhir = kind === 'capsule' ? null : b; // capsule messages stay sealed: no card
    if (kind === 'capsule') {
      try { await BT.capsule.submit(b); done(false, true); }
      catch (x) { show(BT.ditutup(x) ? 'Kapsul waktu sedang ditutup. Coba lagi nanti.' : offline(x) ? 'Sinyal sedang lemah. Coba kirim lagi sebentar.' : /Terlalu banyak/.test(x.message) ? 'Pesan sudah kami terima. Kalau mau menulis lagi, tunggu beberapa menit.' : /sudah penuh/.test(x.message) ? 'Kapsul waktu acara ini sudah penuh. Pesan kalian belum tersimpan.' : 'Pesan belum terkirim. Coba lagi.'); }
      finally { btn.disabled = false; btn.textContent = label; }
      if (!kiosk) BT.store.set(NK, b.name);
      return;
    }
    try {
      await BT.submit(b);
      done(false);
    } catch (x) {
      if (offline(x)) { try { await BT.wishQueue.add(b); } catch { const q = BT.store.get(QK, []); q.push(b); BT.store.set(QK, q.slice(-20)); } done(true); }
      else show(BT.ditutup(x) ? 'Ucapan sedang ditutup. Coba kirim lagi nanti.' : /Terlalu banyak/.test(x.message) ? 'Ucapan sudah kami terima. Kalau mau menulis lagi, tunggu beberapa menit.' : 'Ucapan belum terkirim. Coba lagi.');
    } finally { btn.disabled = false; btn.textContent = label; }
    if (!kiosk) BT.store.set(NK, b.name);
  });

  let reset;
  function done(queued, capsule) {
    $('#form').hidden = true; $('#done').hidden = false;
    $('#lead').hidden = $('#capsule-note').hidden = true; document.querySelector('.seg-tabs').hidden = true; // thank-you screen stands alone
    $('#kartu').hidden = kiosk || !terakhir; $('#ajak').hidden = kiosk;
    const kam = !kiosk && BT.kamera(); $('#ke-kamera').hidden = !kam; if (kam) $('#ke-kamera').href = kam;
    if (!kiosk && window.DK_TAMU && !capsule) { // one guest page for every door: remember this wish on this phone
      DK_TAMU.catat(BT.slug, { ucapan: Date.now(), nama: $('#name').value.trim(), u: BT.tamuKode, dc: BT.kameraKode });
      $('#kenangan').href = DK_TAMU.halaman(BT.slug, '../../'); $('#kenangan').hidden = false;
    } // shared tablet: nothing to keep, no ads
    $('#done-msg').textContent = capsule ? `Pesan sudah terkunci di kapsul waktu. Kedua mempelai bisa membukanya mulai ${capsuleDate()}.`
      : queued ? 'Sinyal sedang lemah. Ucapan disimpan di HP ini dan terkirim sendiri begitu ada sinyal.' : BT.T('Ucapan sedang terbang ke layar.');
    $('#done').focus();
    queue();
    if (kiosk) reset = setTimeout(again, 6000);
  }
  function again() {
    clearTimeout(reset);
    ta.value = ''; left(); $('#anon').checked = false;
    if (kiosk) $('#name').value = '';
    $('#done').hidden = true; $('#form').hidden = false; $('#capsule-note').hidden = kind !== 'capsule';
    $('#lead').hidden = kind === 'capsule'; document.querySelector('.seg-tabs').hidden = !duaJenis;
    (kiosk || !$('#name').value ? $('#name') : ta).focus();
  }
  $('#again').addEventListener('click', again);

  // ---------- kartu ucapan: the guest keeps / shares their own wish (1080x1350, event theme) ----------
  function kartu(w) {
    const c = Object.assign(document.createElement('canvas'), { width: 1080, height: 1350 }), g = c.getContext('2d');
    const cs = getComputedStyle(document.body), v = (n, d) => cs.getPropertyValue(n).trim() || d;
    const bg = v('--bg', '#FBF6EC'), fg = v('--fg', '#2A1A1C'), ac = v('--accent', '#5E1C26');
    g.fillStyle = bg; g.fillRect(0, 0, 1080, 1350);
    g.strokeStyle = ac; g.lineWidth = 3; g.strokeRect(54, 54, 972, 1242); g.lineWidth = 1; g.strokeRect(68, 68, 944, 1214);
    g.textAlign = 'center'; g.fillStyle = ac; g.font = `600 30px ${L.fontBody}`; g.fillText('UCAPAN UNTUK', 540, 190);
    g.fillStyle = fg; g.font = `400 74px ${L.fontDisplay}`; g.fillText(BT.names(), 540, 285, 880);
    // wish text: shrink until it fits 8 lines
    let size = 54, lines;
    const pecah = (t) => { const out = []; let l = ''; for (const kata of t.split(/\s+/)) { const coba = l ? l + ' ' + kata : kata; if (g.measureText(coba).width > 840 && l) { out.push(l); l = kata; } else l = coba; } if (l) out.push(l); return out; };
    do { g.font = `400 ${size}px ${L.fontDisplay}`; lines = pecah(w.text); size -= 4; } while (lines.length > 8 && size > 30);
    const lh = size * 1.45, y0 = 700 - (lines.length * lh) / 2;
    lines.forEach((l, i) => g.fillText(l, 540, y0 + i * lh + lh / 2));
    if (!w.anon) { g.fillStyle = ac; g.font = `600 36px ${L.fontBody}`; g.fillText(w.name, 540, Math.max(1010, y0 + lines.length * lh + 70), 860); }
    g.fillStyle = fg; g.globalAlpha = 0.6; g.font = `400 24px ${L.fontBody}`; g.fillText('dibuat oleh dua kenari', 540, 1240); g.globalAlpha = 1;
    return new Promise((ok) => c.toBlob(ok, 'image/png'));
  }
  $('#kartu').addEventListener('click', async () => {
    if (!terakhir) return;
    const blob = await kartu(terakhir), file = new File([blob], `ucapan-${BT.slug}.png`, { type: 'image/png' });
    try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: `Ucapan untuk ${BT.names()}` }); }
    catch (x) { if (x.name === 'AbortError') return; }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  // Antrean offline: kirim satu per satu, berhenti di kegagalan jaringan pertama.
  let flushing = false;
  async function flush() {
    if (flushing) return; flushing = true;
    try {
      // Antrean lama (versi sebelumnya, localStorage) dipindah ke IndexedDB sekali.
      for (const b of BT.store.get(QK, [])) await BT.wishQueue.add(b).catch(() => {});
      BT.store.set(QK, []);
      for (const it of await BT.wishQueue.list()) {
        try { await BT.submit(it); } catch (x) { if (offline(x) || BT.ditutup(x)) break; } // error lain (mis. batas spam) = buang supaya antrean tidak macet
        await BT.wishQueue.done(it.k);
      }
    } catch {} finally { flushing = false; queue(); }
  }
  async function queue() {
    const n = (await BT.wishQueue.list().catch(() => [])).length + BT.store.get(QK, []).length, el = $('#queue');
    el.hidden = !n;
    el.textContent = n ? `${n} ucapan menunggu sinyal untuk dikirim…` : '';
  }
  addEventListener('online', flush);
  setInterval(() => navigator.onLine && flush(), 15000);
  queue(); flush();
})();
