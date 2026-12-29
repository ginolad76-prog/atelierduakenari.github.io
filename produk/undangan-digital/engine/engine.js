// Mesin undangan: membaca ?e=<slug>&u=<kode tamu>, memuat data acara + gaya, lalu mengisi halaman.
// Mode DEMO (config kosong): data dari ../events/<slug>.json, RSVP & ucapan disimpan di localStorage HP tamu.
// Mode SUPABASE: semua lewat fungsi RPC di supabase/schema.sql (tamu tidak pernah menulis tabel langsung).
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const qs = new URLSearchParams(location.search);
  const slug = (qs.get('e') || '').replace(/[^a-z0-9-]/gi, '');
  const code = (qs.get('u') || '').replace(/[^a-z0-9]/gi, '').slice(0, 16);
  // ?kepada=Nama: the host types the guest's name into a shared link (no guest list needed). Shown as text only.
  const kepada = (qs.get('kepada') || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
  const cfg = window.UNDANGAN_CONFIG || {};
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- data ----------
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
  };
  // Weak signal: a request gives up after 15 s (the guest sees "check your signal" and can retry) instead of spinning forever.
  async function rpc(fn, args) {
    if (navigator.onLine === false) throw new Error('offline');
    const stop = new AbortController(), t = setTimeout(() => stop.abort(), 15000);
    const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', signal: stop.signal,
      headers: { ...cfg.SKEMA, apikey: cfg.SUPABASE_ANON_KEY, Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    }).finally(() => clearTimeout(t));
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  // Pantau/Kunci (supabase/pintu.sql): a random key kept on this phone, one per invitation. The database stores only its hash.
  const hpKey = () => { const k = `hp:${slug}`; let v = store.get(k, null); if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set(k, v); } return v; };
  const bukaHp = (siapa = null) => rpc('undangan_buka', { p_slug: slug, p_code: code, p_hp: hpKey(), p_siapa: siapa });
  let kunci = false; // Kunci: everything the guest sends or reads goes with the phone's key
  const kirimHp = (apa, isi) => rpc('tamu_kirim', { p_slug: slug, p_code: code, p_hp: hpKey(), p_apa: apa, p_isi: isi });
  const api = live ? {
    async event() {
      const d = await rpc('get_event', { p_slug: slug, p_code: code || null }); if (!d) throw new Error('not found');
      if (!d.hp_kunci) return d;
      const r = await bukaHp(); // Kunci: the contents only come with "masuk", so this phone registers here, not at the open button
      if (r.status === 'masuk' && r.isi) { kunci = true; return r.isi; }
      return { ...d, hp_status: r.status, hp_dibuka: r.dibuka || 0 };
    },
    hitungBuka() { if (code && ev.guest_name && !kunci && !qs.has('lihat')) bukaHp().catch(() => {}); }, // Pantau: counted once per phone; ?lihat = the couple checking the link
    async rsvp(b) {
      if (kunci) return kirimHp('rsvp', { name: b.name, attend: b.attend, count: b.count, answers: b.answers || {} });
      const a = { p_slug: slug, p_code: code || null, p_name: b.name, p_attend: b.attend, p_count: b.count };
      // Extra answers need submit_rsvp_v2; an older database without it still keeps the RSVP itself.
      if (b.answers && Object.keys(b.answers).length) {
        try { return await rpc('submit_rsvp_v2', { ...a, p_answers: b.answers }); } catch (e) { if (!/submit_rsvp_v2/.test(e.message)) throw e; }
      }
      return rpc('submit_rsvp', a);
    },
    wish: (b) => kunci ? kirimHp('ucapan', { name: b.name, text: b.text, anon: b.anon, trap: b.trap }) : rpc('submit_wish', { p_slug: slug, p_code: code || null, p_name: b.name, p_text: b.text, p_anon: b.anon, p_trap: b.trap }),
    // p_code lets an invited guest read wishes behind Pintu Tamu; a database not yet updated only knows p_slug
    wishes: () => kunci ? rpc('tamu_ucapan', { p_slug: slug, p_code: code, p_hp: hpKey() }) : rpc('get_wishes', { p_slug: slug, p_code: code || null }).catch((e) => { if (/get_wishes/.test(e.message)) return rpc('get_wishes', { p_slug: slug }); throw e; }),
    like: (id) => rpc('like_wish', { p_slug: slug, p_wish: id }),
    giftConfirm: (b) => kunci ? kirimHp('hadiah', { name: b.name, via: b.via, note: b.note, trap: b.trap }) : rpc('submit_gift', { p_slug: slug, p_code: code || null, p_name: b.name, p_via: b.via, p_note: b.note, p_trap: b.trap }),
    pintuMasuk: (kode, nama) => rpc('pintu_masuk', { p_slug: slug, p_kode: kode, p_nama: nama }),
    pintuMinta: (b) => rpc('pintu_minta_izin', { p_slug: slug, p_nama: b.name, p_hp: b.phone, p_pesan: b.note, p_trap: b.trap }),
  } : {
    async event() {
      const r = await fetch(`../events/${slug}.json`, { cache: 'no-store' });
      if (!r.ok) throw new Error('not found');
      const ev = await r.json();
      // demo_guests: "kode": "Nama"  atau  "kode": { "name", "grp", "max" } (sama dengan kolom guests.name/grp/max_pax)
      const g = (ev.demo_guests || {})[code];
      ev.guest_name = (typeof g === 'string' ? g : g?.name) || null;
      ev.guest_group = (typeof g === 'object' && g?.grp) || null;
      ev.guest_max = (typeof g === 'object' && g?.max) || null;
      // Pintu Tamu in a demo: same flags the database sends for a locked invitation (the demo still has the full JSON)
      if (ev.pintu?.aktif && !ev.guest_name) Object.assign(ev, { pintu_terkunci: true, pintu_bersama: !!ev.pintu.kode, pintu_wa: String(ev.pintu.wa || '').replace(/\D/g, '') || null });
      return ev;
    },
    async rsvp(b) { await wait(500); store.set(`rsvp:${slug}`, b); },
    async pintuMasuk(kode, nama) { await wait(500); return String(kode).trim().toUpperCase() === String(ev.pintu?.kode || '').trim().toUpperCase() ? 'demo' : null; },
    async pintuMinta() { await wait(500); },
    async wish(b) {
      await wait(500);
      if (b.trap) return;
      const list = store.get(`wish:${slug}`, []);
      const r = store.get(`rsvp:${slug}`, null);
      list.unshift({ id: `l${Date.now()}`, name: b.anon ? null : b.name, text: b.text, attend: r ? r.attend : null, at: new Date().toISOString() });
      store.set(`wish:${slug}`, list.slice(0, 50));
    },
    async wishes() { return [...store.get(`wish:${slug}`, []), ...(ev.demo_wishes || []).map((w, i) => ({ id: `d${i}`, ...w }))]; },
    async like() { await wait(200); },
    async giftConfirm(b) { await wait(500); if (b.trap) return; store.set(`hadiah:${slug}`, [...store.get(`hadiah:${slug}`, []), { ...b, at: new Date().toISOString() }]); },
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  // ?draf=1: "Lihat dulu" in the owner's dashboard. The unpublished content lives only on that phone (localStorage, same site), so a guest
  // opening this address finds nothing. Nothing is sent from here.
  const lihatDraf = qs.has('draf');
  if (lihatDraf) Object.assign(api, {
    async event() {
      const d = store.get(`dk-draf:${slug}`, null);
      if (!d?.config || !/^[a-z0-9-]{2,30}$/.test(d.style || '')) throw new Error('not found');
      return { ...d.config, style: d.style, guest_name: 'Tamu Contoh', guest_group: null, guest_max: 4 };
    },
    hitungBuka() {}, rsvp: () => wait(300), wish: () => wait(300), wishes: async () => [], like: async () => {}, giftConfirm: () => wait(300),
  });
  // Fonts are decoration: when Google Fonts does not answer, the invitation opens after 3 s with the fallback font (the real one swaps in later).
  let batasHuruf; // one shared 3 s limit for all font steps together
  const sabar = (p) => Promise.race([p, batasHuruf ||= wait(3000)]);
  // Drafts: names, the wish text, the gift note and unsent RSVP answers are kept on the guest's phone until sent.
  const draf = {
    get: () => store.get(`draf:${slug}`, {}),
    set(id, v) { const d = draf.get(); if (v) d[id] = v; else delete d[id]; store.set(`draf:${slug}`, d); },
    ikat(el) {
      if (!el || !el.id) return;
      const v = draf.get()[el.id];
      if (v != null && !el.value) el.value = v;
      el.addEventListener('input', () => draf.set(el.id, el.value.slice(0, 400)));
    },
  };
  // One request at a time per form: a second tap (or Enter) while sending does nothing.
  const sekali = (f) => { let sibuk = false; return async (e) => { e.preventDefault(); if (sibuk) return; sibuk = true; try { await f(e); } finally { sibuk = false; } }; };

  // ---------- helpers ----------
  // Small states share one look: the theme's own object (.benda in its theme.css), a title, one sentence. Used by RSVP sent and empty wishes.
  // Every style speaks in its own words: theme.kata = { hadir, tidak, kosong }, each [title, sentence] with {nama} {jumlah} {tanggal} {pengantin}.
  const KATA = {
    hadir: ['Sampai bertemu,\n{nama}!', 'Kami catat {jumlah} orang untuk {tanggal}. Kalau rencananya berubah, ubah saja jawabannya di sini.'],
    tidak: ['Terima kasih kabarnya,\n{nama}', 'Doa dari jauh juga sampai ke kami. Kalau ternyata bisa datang, ubah saja jawabannya di sini.'],
    kosong: ['Ucapan pertama, dari Anda?', 'Belum ada yang menulis. Doa Anda akan jadi yang pertama dibaca {pengantin}.'],
  };
  // The owner's own sentence (config.kalimat, dashboard) wins over the theme's, the theme's over ours.
  const kalimat = (k) => { const t = ev.kalimat?.[k]; return typeof t === 'string' && t.trim() ? t.trim() : ''; };
  const kata = (apa, isi) => balas(...(theme.kata?.[apa] || KATA[apa]).map((t, i) => (kalimat(`${apa}_${i ? 'isi' : 'judul'}`) || t).replace(/\{(\w+)\}/g, (m, x) => isi[x] ?? m)));
  // A wrong or missing answer: say it, mark the field, and go there; the mark leaves with the first change.
  const salah = (err, teks, el) => {
    err.textContent = teks; err.hidden = false; if (!el) return;
    const kotak = el.type === 'radio' ? el.closest('fieldset, .field, .choices') || el.parentElement : el;
    kotak.classList.add('isi-salah'); el.setAttribute('aria-invalid', 'true');
    const beres = () => { kotak.classList.remove('isi-salah'); el.removeAttribute('aria-invalid'); err.hidden = true; };
    (el.type === 'radio' ? kotak : el).addEventListener(el.type === 'radio' ? 'change' : 'input', beres, { once: true });
    el.focus();
  };
  const balas = (judul, isi) => `<i class="benda" aria-hidden="true"></i><b>${esc(judul)}</b><span>${esc(isi)}</span>`;
  let ev, guest, theme;
  // config.bagian_mati = ['galeri', 'ucapan', ...]: parts the owner switched off (dashboard, Isi undangan). Their content stays stored.
  const mati = (b) => Array.isArray(ev.bagian_mati) && ev.bagian_mati.includes(b);
  const ISI_BAGIAN = { kutipan: ['quote'], mempelai: ['couple'], susunan: ['rundown'], cerita: ['story'], galeri: ['gallery'], video: ['videos'],
    info: ['dress_code', 'rules'], siaran: ['livestream', 'siaran'], turut: ['turut'] };
  // parts made of content disappear with it; themes and menus already leave out what is empty
  const buangMati = () => { for (const [b, isi] of Object.entries(ISI_BAGIAN)) if (mati(b)) isi.forEach((k) => delete ev[k]); };
  function tutupBagian() {
    if (mati('hitung')) $('.sec.countdown').hidden = true;
    if (mati('ucapan')) $('.sec.wishes').hidden = true;
    if (mati('rsvp')) { // a guest with a personal link still needs the entry QR that lives in this section
      $('#rsvp-form').hidden = true; $('#h-rsvp').textContent = 'Kartu masuk';
      if ($('#qr-wrap').hidden) $('.sec.rsvp').hidden = true;
    }
  }
  // config.jenis decides the words and which sections show; the theme never does. No value = wedding.
  const JENIS = {
    wedding: { label: 'Undangan Pernikahan', acara: 'pernikahan', tuan: 'Mempelai', hitung: 'Menuju hari bahagia', cerita: 'Cerita kami', ucapan: 'Ucapan & doa', amplop: true,
      penutup: 'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.', story: 'Pernikahan' },
    birthday: { label: 'Undangan Ulang Tahun', acara: 'ulang tahun', tuan: 'Yang berulang tahun', hitung: 'Menuju hari istimewa', cerita: 'Perjalanan', ucapan: 'Ucapan & doa', amplop: true,
      penutup: 'Kami tunggu kedatangannya, ya. Sampai ketemu di pesta!', story: 'Ulang tahun' },
    religious_family: { label: 'Undangan Syukuran', acara: 'syukuran', tuan: 'Keluarga', hitung: 'Menuju hari baik', cerita: 'Kisah keluarga', ucapan: 'Doa & ucapan', amplop: true,
      penutup: 'Atas kehadiran dan doa Bapak/Ibu/Saudara/i, kami sekeluarga mengucapkan terima kasih.', story: 'Syukuran' },
    milestone: { label: 'Undangan Perayaan', acara: 'perayaan', tuan: 'Yang kami rayakan', hitung: 'Menuju hari perayaan', cerita: 'Perjalanan', ucapan: 'Ucapan', amplop: true,
      penutup: 'Terima kasih sudah datang dan merayakan bersama kami.', story: 'Perayaan' },
    corporate_community: { label: 'Undangan Acara', acara: 'acara', tuan: 'Penyelenggara', hitung: 'Menuju hari acara', cerita: 'Tentang acara', ucapan: 'Pesan untuk penyelenggara', amplop: false,
      penutup: 'Terima kasih atas kehadiran Anda.', story: 'Undangan' },
  };
  const jenis = () => JENIS[ev.jenis] || JENIS.wedding;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const get = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
  const fmtDate = (iso, opt) => new Intl.DateTimeFormat('id-ID', { timeZone: ev.timezone || 'Asia/Makassar', ...opt }).format(new Date(iso));
  const load = (tag, attrs) => new Promise((ok, no) => { const el = Object.assign(document.createElement(tag), attrs); el.onload = ok; el.onerror = no; document.head.appendChild(el); });

  function applyTheme() {
    document.body.classList.add(`theme-${ev.style}`);
    document.documentElement.dataset.motif = ev.style; // same hook as bersama/tema.js, so shared ornaments match
    for (const [k, v] of Object.entries(ev.theme || {})) if (/^[a-z-]+$/.test(k)) document.documentElement.style.setProperty(`--${k}`, v);
    // ev.theme.warna: one of the style's own colour choices (.theme-x[data-warna=…] in its theme.css); samples can be tried with ?warna=
    const warna = (ev.is_sample && new URLSearchParams(location.search).get('warna')) || ev.theme?.warna;
    if (/^[a-z]{1,20}$/.test(warna || '')) document.body.dataset.warna = warna;
    document.title = `${ev.names.join(' & ')} · Undangan`;
    $('meta[name="theme-color"]').content = (ev.theme && ev.theme.bg) || getComputedStyle(document.body).backgroundColor;
    // color-scheme follows the invitation's own background, never the phone's dark mode setting (forced dark would invert it)
    const bg = getComputedStyle(document.body).backgroundColor.match(/\d+(\.\d+)?/g)?.map(Number) || [255, 255, 255];
    const gelap = (0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2]) < 110;
    document.documentElement.style.colorScheme = gelap ? 'dark' : 'only light';
    const m = $('meta[name="color-scheme"]'); if (m) m.content = gelap ? 'dark' : 'only light';
  }

  function bind() {
    const names = ev.names.map(esc);
    const vals = {
      label: ev.label || jenis().label,
      names: names.join(' &amp; '),
      'names-break': `${names[0]}${names[1] ? `<span class="amp">&amp;</span>${names[1]}` : ''}`,
      guest: esc(guest),
      parents: esc(ev.parents || ''),
      'date-long': fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
      closing: esc(ev.closing || jenis().penutup),
    };
    document.querySelectorAll('[data-bind]').forEach((el) => {
      const k = el.dataset.bind;
      el.innerHTML = k in vals ? (k === 'label' ? esc(vals[k]) : vals[k]) : esc(get(ev, k));
    });
    const j = jenis();
    [['couple', j.tuan], ['count', j.hitung], ['sched'], ['story', j.cerita], ['gal'], ['guide'], ['rsvp'], ['gift'], ['wish', j.ucapan], ['closing']]
      .forEach(([k, t]) => { const x = kalimat(k) || t; if (x) $(`#h-${k}`).textContent = x; });
    if (kalimat('gift_isi')) $('#gift-sec > .muted').textContent = kalimat('gift_isi');
    ev.acara = j.acara; // themes may say "Kamu diundang ke <acara> kami"
    document.querySelectorAll('[data-if]').forEach((el) => { el.hidden = !get(ev, el.dataset.if); });
    if (!ev.parents) $('.parents').hidden = true;
    if (ev.kredit === false) $('.credit').hidden = true; // premium packages may hide "dibuat oleh dua kenari"
  }

  function schedule() {
    // items for other guest groups are already gone (engine/jadwal.js)
    const items = (ev.schedule || []).filter((s) => s && s.title && s.start && !isNaN(new Date(s.start)));
    if (!items.length) { $('.sec.schedule').hidden = true; return; }
    $('#sched').innerHTML = items.map((s) => `
      <article class="card">
        <h3>${esc(s.title)}</h3>
        <p>${fmtDate(s.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
        <p class="muted">${fmtDate(s.start, { hour: '2-digit', minute: '2-digit' })}${s.end ? ` – ${fmtDate(s.end, { hour: '2-digit', minute: '2-digit' })}` : ''} ${esc(ev.tz_label || 'WITA')}</p>
        <p>${esc(s.place)}</p>
        ${s.notes ? `<p class="muted note">${esc(s.notes)}</p>` : ''}
        <a class="btn btn-ghost" target="_blank" rel="noopener" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.maps_query || s.place)}">Buka di Google Maps</a>
      </article>`).join('');
    // ev.rundown = [{ time: '09.00', title: 'Akad nikah', note? }]: susunan acara bergaris waktu, di bawah kartu acara.
    const rd = (ev.rundown || []).filter((r) => r && r.title);
    if (rd.length) {
      $('#rundown-list').innerHTML = rd.map((r) => `<li>${r.time ? `<b>${esc(r.time)}</b>` : ''}<span>${esc(r.title)}</span>${r.note ? `<small>${esc(r.note)}</small>` : ''}</li>`).join('');
      $('#rundown').hidden = false;
    }
    $('#ics').onclick = () => {
      const z = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dua kenari//undangan//ID'];
      for (const s of items) lines.push('BEGIN:VEVENT', `UID:${slug}-${z(s.start)}@duakenari`, `DTSTAMP:${z(new Date().toISOString())}`, `DTSTART:${z(s.start)}`, `DTEND:${z(s.end || s.start)}`, `SUMMARY:${s.title} ${ev.names.join(' & ')}`, `LOCATION:${s.place}`, 'END:VEVENT');
      lines.push('END:VCALENDAR');
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' })), download: `${slug}.ics` });
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    };
  }

  function countdown() {
    const t = new Date(ev.date).getTime();
    // Tanggal besar "simpan tanggal" (angka hari, bulan, tahun). Gaya yang memakainya menampilkannya lewat CSS (.tgl-besar).
    if (!isNaN(t)) {
      const el = $('#tgl-besar');
      el.innerHTML = `<b>${fmtDate(ev.date, { day: 'numeric' })}</b><span>${esc(fmtDate(ev.date, { month: 'long' }))}</span><i>${fmtDate(ev.date, { year: 'numeric' })}</i>`;
      el.setAttribute('aria-label', fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }));
      el.hidden = false;
    }
    // over = after the last item's end (or 12 hours after it starts when no end is given)
    const selesai = Math.max(t + 432e5, ...(ev.schedule || []).map((s) => (s?.end ? Date.parse(s.end) : Date.parse(s?.start) + 432e5) || 0));
    const tick = () => {
      let d = Math.max(0, t - Date.now());
      if (!d) {
        $('#cd').hidden = true; $('#cd-done').hidden = false;
        const kata = Date.now() < selesai ? 'Hari yang ditunggu sudah tiba. Sampai bertemu di sana!' : 'Hari bahagianya sudah lewat. Terima kasih sudah ikut mendoakan.';
        if ($('#cd-done').textContent !== kata) $('#cd-done').textContent = kata;
        return;
      }
      const set = (k, v) => { const b = $(`[data-cd="${k}"]`); if (b.textContent !== String(v)) b.innerHTML = `<span class="gulir">${v}</span>`; };
      set('d', Math.floor(d / 864e5)); set('h', Math.floor(d / 36e5) % 24); set('m', Math.floor(d / 6e4) % 60); set('s', Math.floor(d / 1e3) % 60);
    };
    tick(); setInterval(tick, 1000);
  }

  function gift() {
    // ev.gift = rekening, ev.gift_address = { name, phone, address } (alamat kirim kado), ev.qris = { src, alt } (gambar dari pengantin)
    const acc = ev.gift || [], addr = ev.gift_address, qris = ev.qris && safeUrl(ev.qris.src, true);
    if (!acc.length && !(addr && addr.address) && !qris) return;
    if (ev.amplop === false || mati('amplop') || (ev.amplop !== true && !jenis().amplop)) return; // config.amplop overrides the event type
    $('#gift-sec').hidden = false;
    const cards = acc.map((g, i) => `
      <article class="card rek"><h3>${esc(g.bank)}</h3><p>${esc(g.holder)}</p><p class="acct" id="acct-${i}">${esc(g.number)}</p>
      <button type="button" class="btn btn-ghost copy" data-copy="${i}" data-label="Salin nomor">Salin nomor</button></article>`);
    if (qris) cards.push(`<article class="card"><h3>QRIS</h3><img class="qris" src="${esc(qris)}" alt="${esc(ev.qris.alt || 'Kode QRIS untuk tanda kasih')}" width="600" height="600" loading="lazy"><p class="muted">Pindai dengan aplikasi bank atau dompet digital.</p></article>`);
    if (addr && addr.address) cards.push(`<article class="card"><h3>Kirim kado</h3>${addr.name ? `<p>${esc(addr.name)}${addr.phone ? ` · ${esc(addr.phone)}` : ''}</p>` : ''}
      <p class="acct" id="acct-alamat">${esc(addr.address)}</p><button type="button" class="btn btn-ghost copy" data-copy="alamat" data-label="Salin alamat">Salin alamat</button></article>`);
    $('#gift').innerHTML = cards.join('');
    $('#gift').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-copy]'); if (!b) return;
      const no = $(`#acct-${b.dataset.copy}`), alamat = b.dataset.copy === 'alamat';
      // banks refuse spaces and dots, so an account number is copied as digits only
      const txt = !alamat && /^[\d\s.-]+$/.test(no.textContent) ? no.textContent.replace(/\D/g, '') : no.textContent;
      try {
        await navigator.clipboard.writeText(txt); b.textContent = 'Tersalin'; no.classList.add('tersalin'); window.DK_SENTUH?.sukses(b);
        toast(alamat ? 'Alamat tersalin' : 'Nomor tersalin, tinggal tempel di aplikasi bank');
      } catch { getSelection().selectAllChildren(no); b.textContent = 'Tekan lama yang diblok, lalu Salin'; }
      clearTimeout(b.jam); b.jam = setTimeout(() => { b.textContent = b.dataset.label; no.classList.remove('tersalin'); }, 5000);
    });
    // "Sudah kirim hadiah": demo = disimpan di HP; live hanya bila RPC submit_gift sudah dipasang (ev.konfirmasi_hadiah === true).
    if (live && ev.konfirmasi_hadiah !== true) return;
    const f = $('#gift-form'), btn = $('#gift-btn'), err = $('#gift-err'), ok = $('#gift-ok');
    f.hidden = false;
    if (!code || !ev.guest_name) $('#gift-name-wrap').hidden = false;
    if (!(addr && addr.address)) f.via.querySelector('[value="kado"]').remove();
    if (!qris) f.via.querySelector('[value="qris"]').remove();
    if (!acc.length) f.via.querySelector('[value="transfer"]').remove();
    ['#gift-name', '#gift-note'].forEach((q) => draf.ikat($(q)));
    // after a confirmation the button stays "sent" until the guest changes something, so a second tap never sends it twice
    f.addEventListener('input', () => { if (btn.dataset.terkirim) { delete btn.dataset.terkirim; btn.disabled = false; btn.textContent = 'Konfirmasi sudah kirim hadiah'; } });
    f.addEventListener('submit', sekali(async () => {
      err.hidden = true; ok.hidden = true;
      const name = (ev.guest_name || $('#gift-name').value).trim();
      if (!name) { salah(err, 'Tulis nama Anda dulu, supaya pengantin tahu dari siapa.', $('#gift-name')); return; }
      btn.disabled = true; btn.textContent = 'Mengirim…';
      try {
        await api.giftConfirm({ name, via: f.via.value, note: f.note.value.trim(), trap: $('#gift-web').value });
        ok.textContent = 'Terima kasih! Kabar Anda sudah kami terima.'; ok.hidden = false; f.note.value = ''; draf.set('gift-note');
        btn.dataset.terkirim = '1'; btn.textContent = 'Sudah terkirim'; return;
      } catch { err.textContent = 'Gagal terkirim. Periksa sinyal lalu coba lagi.'; err.hidden = false; }
      btn.disabled = false; btn.textContent = 'Konfirmasi sudah kirim hadiah';
    }));
  }
  function rsvp() {
    const f = $('#rsvp-form'), btn = $('#rsvp-btn'), err = $('#rsvp-err'), ok = $('#rsvp-ok');
    if (!code || !ev.guest_name) $('#rsvp-name-wrap').hidden = false;
    // Number of people is capped per guest (guests.max_pax via get_event.guest_max); open links keep a small default.
    // Personal guest without guest_max (older database) = 10, same default as the server; open links = 5.
    const max = Math.max(1, Math.min(20, parseInt(ev.guest_max, 10) || (code && ev.guest_name ? 10 : 5)));
    f.count.innerHTML = Array.from({ length: max }, (_, i) => `<option${i + 1 === Math.min(2, max) ? ' selected' : ''}>${i + 1}</option>`).join('');
    $('#count-max').textContent = `maksimal ${max} orang`;
    // config.rsvp_tanya = [{ id, label, tipe: 'angka'|'pilihan'|'teks', pilihan?: [], wajib?: true }], asked only of guests who attend.
    const tanya = (Array.isArray(ev.rsvp_tanya) ? ev.rsvp_tanya : []).filter((q) => q && /^[a-z0-9_]{1,30}$/.test(q.id) && q.label).slice(0, 12);
    $('#rsvp-tanya').innerHTML = tanya.map((q) => {
      const id = `tanya-${q.id}`, lab = `<label for="${id}">${esc(q.label)}${q.wajib ? '' : ' <small class="hint">boleh dikosongkan</small>'}</label>`;
      if (q.tipe === 'pilihan' && Array.isArray(q.pilihan) && q.pilihan.length) return `<div class="field">${lab}<select id="${id}" data-tanya="${q.id}"><option value="">Pilih</option>${q.pilihan.slice(0, 20).map((o) => `<option>${esc(o)}</option>`).join('')}</select></div>`;
      if (q.tipe === 'angka') return `<div class="field">${lab}<input id="${id}" data-tanya="${q.id}" type="number" inputmode="numeric" min="0" max="999"></div>`;
      return `<div class="field">${lab}<input id="${id}" data-tanya="${q.id}" maxlength="200"></div>`;
    }).join('');
    const isian = () => [...document.querySelectorAll('[data-tanya]')];
    const prev = live ? null : store.get(`rsvp:${slug}`, null);
    const sync = () => { $('#count-wrap').hidden = $('#rsvp-tanya').hidden = f.attend.value === 'no'; };
    if (prev) { f.attend.value = prev.attend; f.count.value = String(Math.min(prev.count || 1, max));
      isian().forEach((el) => { if (prev.answers && prev.answers[el.dataset.tanya] != null) el.value = prev.answers[el.dataset.tanya]; }); ok.textContent = 'Jawaban Anda sudah tersimpan. Anda bisa mengubahnya kapan saja.'; ok.hidden = false; btn.textContent = 'Ubah konfirmasi'; }
    draf.ikat($('#rsvp-name'));
    // unsent answers (attend, count, extra questions) come back after a reload
    const d0 = draf.get().rsvp;
    if (!prev && d0) { if (d0.attend) f.attend.value = d0.attend; if (d0.count) f.count.value = String(Math.min(+d0.count || 1, max));
      isian().forEach((el) => { if (d0.answers?.[el.dataset.tanya] != null) el.value = d0.answers[el.dataset.tanya]; }); }
    const simpanDraf = () => draf.set('rsvp', { attend: f.attend.value, count: f.count.value, answers: Object.fromEntries(isian().map((el) => [el.dataset.tanya, el.value])) });
    f.addEventListener('change', sync); f.addEventListener('change', simpanDraf); f.addEventListener('input', simpanDraf); sync();
    f.addEventListener('submit', sekali(async () => {
      err.hidden = true; ok.hidden = true;
      const name = (ev.guest_name || $('#rsvp-name').value).trim();
      if (!name) { salah(err, 'Tulis nama Anda dulu.', $('#rsvp-name')); return; }
      if (!f.attend.value) { salah(err, 'Pilih dulu, Anda bisa hadir atau tidak.', f.querySelector('[name=attend]')); return; }
      const answers = {};
      if (f.attend.value === 'yes') for (const el of isian()) {
        const q = tanya.find((t) => t.id === el.dataset.tanya), v = el.value.trim();
        if (!v && q.wajib) { salah(err, `Isi dulu: ${q.label}.`, el); return; }
        if (v) answers[q.id] = q.tipe === 'angka' ? Math.max(0, Math.min(999, parseInt(v, 10) || 0)) : v;
      }
      btn.disabled = true; btn.textContent = 'Mengirim…';
      try {
        await api.rsvp({ name, attend: f.attend.value, count: f.attend.value === 'yes' ? +f.count.value : 0, answers });
        ok.innerHTML = kata(f.attend.value === 'yes' ? 'hadir' : 'tidak', { nama: name, jumlah: f.count.value, tanggal: fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long' }) });
        ok.hidden = false; btn.textContent = 'Ubah konfirmasi'; draf.set('rsvp'); segel('terkirim');
      } catch {
        // offline: a guest with a personal link is answered for automatically once the signal is back (their answer is replaced, never doubled)
        const nanti = navigator.onLine === false && code && ev.guest_name;
        err.textContent = nanti ? 'Sinyalnya putus. Jawaban Anda tersimpan dan terkirim sendiri begitu sinyal kembali, asal halaman ini tetap terbuka.' : 'Belum terkirim. Jawaban Anda tetap tersimpan, coba kirim lagi sebentar lagi.';
        err.hidden = false; btn.textContent = 'Kirim lagi';
        if (nanti) addEventListener('online', () => setTimeout(() => { if (!err.hidden) f.requestSubmit(); }, 1500), { once: true });
      }
      btn.disabled = false;
    }));
  }

  // Optional sections, shown only when the event fills them in.
  const safeUrl = (u, rel) => (typeof u === 'string' && (/^https:\/\//.test(u) || (rel && /^(\.\.\/|\/(?!\/))[^:]*$/.test(u))) ? u : null);
  // YouTube video id from a link (watch, youtu.be, shorts, live, embed) or a bare 11-character id
  const yt = (v) => (String(v || '').match(/(?:v=|youtu\.be\/|shorts\/|live\/|embed\/)([\w-]{11})/) || String(v || '').match(/^([\w-]{11})$/) || [])[1];
  // tap-to-play YouTube: only a thumbnail until tapped, then youtube-nocookie
  const ytTombol = (id, label) => `<button type="button" class="vid-yt" data-yt="${id}" aria-label="${esc(label)}"><img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt="" width="480" height="360" loading="lazy"><span class="vid-play" aria-hidden="true"></span></button>`;
  const ytPutar = (e) => { const b = e.target.closest('.vid-yt'); if (b) b.outerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${b.dataset.yt}?autoplay=1&rel=0" title="${esc(b.getAttribute('aria-label'))}" width="560" height="315" allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen></iframe>`; };
  function extras() {
    const story = (ev.story || []).filter((x) => x && x.title);
    if (story.length) {
      $('#story').innerHTML = story.map((x) => `<li>${ev.tanpa_foto !== true && x.photo && img(x.photo) ? `<figure class="story-foto">${img(x.photo)}</figure>` : ''}${x.date ? `<span class="when">${esc(x.date)}</span>` : ''}<h3>${esc(x.title)}</h3>${x.text ? `<p>${esc(x.text)}</p>` : ''}</li>`).join('');
      $('.sec.story').hidden = false;
    }
    const pics = ev.tanpa_foto === true ? [] : (ev.gallery || []).filter((g) => g && safeUrl(g.src, true));
    videos();
    if (pics.length) {
      $('#gal').innerHTML = pics.map((g, i) => `<figure><button type="button" class="gal-open" data-i="${i}" aria-label="Perbesar foto ${i + 1}">${img(g)}</button>${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('');
      $('#lb-track').innerHTML = pics.map((g) => img(g)).join('');
      const lb = $('#lightbox');
      $('#gal').addEventListener('click', (e) => {
        const b = e.target.closest('.gal-open'); if (!b) return;
        lb.showModal(); history.pushState({ lb: 1 }, '');
        const t = $('#lb-track'); t.scrollTo({ left: t.clientWidth * +b.dataset.i, behavior: 'instant' });
      });
      // Back button / swipe-back closes the viewer (and only the viewer); closing it any other way removes that history step.
      addEventListener('popstate', () => { if (lb.open) lb.close(); });
      lb.addEventListener('close', () => { if (history.state?.lb) history.back(); });
      $('#lb-close').onclick = () => lb.close();
      lb.addEventListener('click', (e) => { if (e.target === lb) lb.close(); });
      $('.sec.gallery').hidden = false;
    }
    const parts = [];
    const dc = ev.dress_code;
    if (dc && (dc.text || dc.colors?.length)) {
      const sw = (dc.colors || []).filter((c) => /^#[0-9a-f]{3,8}$/i.test(c)).map((c) => `<span class="swatch" style="background:${c}" title="${c}"></span>`).join('');
      parts.push(`<article class="card"><h3>Dress code</h3>${dc.text ? `<p>${esc(dc.text)}</p>` : ''}${sw ? `<p class="swatches" aria-hidden="true">${sw}</p>` : ''}</article>`);
    }
    if (ev.rules?.length) parts.push(`<article class="card"><h3>Mohon diperhatikan</h3><ul class="rules">${ev.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ul></article>`);
    // livestream.url = YouTube link (watch, youtu.be, /live/ID) or any https page; a YouTube video plays inside the invitation
    const ls = ev.livestream || {}, liveId = yt(ls.youtube) || yt(ls.url), live = safeUrl(ls.url) || (liveId && `https://www.youtube.com/watch?v=${liveId}`);
    if (live) parts.push(`<article class="card"><h3>Siaran langsung</h3><p class="muted">${esc(ls.note || 'Bagi yang berhalangan hadir, ikuti acaranya dari rumah.')}</p>
      ${liveId ? `<div class="vid live-vid">${ytTombol(liveId, 'Putar siaran langsung')}</div>` : ''}
      <a class="btn btn-ghost" target="_blank" rel="noopener" href="${esc(live)}">${esc(ls.label || (liveId ? 'Buka di YouTube' : 'Tonton siaran langsung'))}</a></article>`);
    if (parts.length) { $('#guide').innerHTML = parts.join(''); $('#guide').addEventListener('click', ytPutar); $('.sec.guide').hidden = false; }
    // Jump menu (themes with an explorable desk already have their own navigation).
    if (!theme.hub) {
      const links = [['h-sched', 'Acara', '.sec.schedule'], ['h-guide', 'Info tamu', '.sec.guide'], ['h-rsvp', 'RSVP', '.sec.rsvp'], ['h-wish', 'Ucapan', '.sec.wishes'], ['h-gal', 'Galeri', '.sec.gallery']]
        .filter(([, , sel]) => !$(sel).hidden);
      $('#jump').innerHTML = links.map(([id, label]) => `<a href="#${id}">${label}</a>`).join('');
      $('#jump').hidden = false;
    }
  }

  // Photo-led layout. ev.photos = { cover, hero, countdown, venue, closing }, ev.couple = [{ full_name, parents, photo }].
  // Each photo is { src, alt, pos?, w?, h? }; pos is a CSS object-position like "50% 30%". Without photos the old layout stays.
  const img = (f, eager) => {
    const src = f && safeUrl(f.src, true); if (!src) return '';
    const pos = /^\d{1,3}% \d{1,3}%$/.test(f.pos || '') ? ` style="object-position:${f.pos}"` : '';
    return `<img src="${esc(src)}" alt="${esc(f.alt || '')}" width="${+f.w || 1080}" height="${+f.h || 1440}"${pos} ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`;
  };
  // Identity motif: one frame shape per style (theme.bingkai, path in a 0..1 box), used for every portrait.
  const TEMA = window.DK_TEMA || {}; // produk/bersama/tema.js: shared frame, initials, monogram pattern, event badge
  const BINGKAI = TEMA.BINGKAI || 'M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z';
  const bingkai = (f, eager) => (img(f, eager) ? `${img(f, eager)}<svg class="bingkai-garis" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d="${theme.bingkai || BINGKAI}" vector-effect="non-scaling-stroke"/></svg>` : '');
  const latarFoto = (sec, f) => { const src = f && safeUrl(f.src, true); if (!src) return; sec.style.setProperty('--foto', `url("${src.replace(/["\\()]/g, '')}")`); sec.classList.add('ber-foto'); };
  // Monogram: inisial pasangan dari nama, di dalam bingkai khas gaya (garis ganda). Dipakai di sampul, pemisah, penutup.
  const inisial = () => (TEMA.inisial ? TEMA.inisial(ev.names) : ev.names.map((n) => [...String(n).trim()][0] || '').filter(Boolean).map((c) => c.toLocaleUpperCase('id')));
  const garis = (dobel) => `<svg class="bingkai-garis" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true"><path d="${theme.bingkai || BINGKAI}" vector-effect="non-scaling-stroke"/>${dobel ? `<path d="${theme.bingkai || BINGKAI}" transform="translate(.07 .06) scale(.86 .9)" vector-effect="non-scaling-stroke"/>` : ''}</svg>`;
  const monogram = (huruf = inisial()) => `<div class="monogram" aria-hidden="true">${garis(true)}<span>${huruf.map(esc).join('<i>&amp;</i>')}</span></div>`;
  // Pola monogram dan lencana acara ada di produk/bersama/tema.js supaya layanan lain memakai fungsi yang sama.
  const polaMonogram = (o) => (TEMA.pola ? TEMA.pola(o) : 'none');
  window.DK_POLA = TEMA.pola;
  // Lencana acara: monogram di tengah, nama melingkar, "EST." + tanggal nikah + kota (ev.city). Warna ikut CSS (currentColor).
  const lencana = () => (TEMA.lencana ? `<div class="lencana">${TEMA.lencana({ huruf: inisial(), nama: ev.names, tanggal: ev.date, kota: ev.city,
    bingkai: theme.bingkai || BINGKAI, warna: 'currentColor', huruf_judul: getComputedStyle(document.body).getPropertyValue('--font-display').trim() || 'Georgia, serif' })}</div>` : monogram());
  // Sulur di pojok sampul lengkung (gambar sendiri; gaya bisa mengganti lewat theme.sudut).
  const SUDUT = '<svg viewBox="0 0 120 120" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 116C20 80 44 58 84 48"/><path d="M30 76C26 60 32 44 46 38"/><path d="M58 56C60 42 70 32 84 30"/><path d="M84 48c10-2 20 2 26 10"/></g><g fill="currentColor"><path d="M46 38c-10-2-16 4-16 12 8 0 14-4 16-12z"/><path d="M84 30c-6-8-14-8-20-2 6 6 14 6 20 2z"/><path d="M110 58c-2 10-10 14-18 12 2-8 8-12 18-12z"/><path d="M30 76c-9 2-12 10-9 17 7-3 10-9 9-17z"/><circle cx="66" cy="54" r="3"/><circle cx="16" cy="104" r="3.5"/></g></svg>';
  function photos() {
    // ev.tanpa_foto: klien tidak memajang foto. Foto diganti monogram + ornamen; galeri foto disembunyikan.
    const tanpa = ev.tanpa_foto === true;
    const p = tanpa ? {} : (ev.photos || {});
    if (tanpa) document.body.classList.add('tanpa-foto');
    const aksen = getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#8A6D3B';
    const root = document.documentElement.style, mono = { huruf: inisial(), bingkai: theme.bingkai || BINGKAI };
    root.setProperty('--pola-gelap', polaMonogram({ ...mono, warna: '#F3D9A0', alpha: 0.14 }));
    root.setProperty('--pola-terang', polaMonogram({ ...mono, warna: aksen, alpha: 0.13 }));
    document.body.insertAdjacentHTML('beforeend', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><clipPath id="bingkai-clip" clipPathUnits="objectBoundingBox"><path d="${theme.bingkai || BINGKAI}"/></clipPath></svg>`);
    const adegan = document.body.classList.contains('ad-aktif');
    if (img(p.cover) && !adegan && ev.sampul === 'lengkung') {
      // Sampul berlapis: pola gaya di belakang, foto dalam lengkung, sulur di empat pojok di depan.
      $('#cover').insertAdjacentHTML('afterbegin', `<div class="lengkung-lapis" aria-hidden="true"><figure class="bingkai lengkung-foto">${bingkai(p.cover, true)}</figure>
        ${['kiri-atas', 'kanan-atas', 'kiri-bawah', 'kanan-bawah'].map((k) => `<span class="sudut sudut-${k}">${theme.sudut || SUDUT}</span>`).join('')}</div>`);
      $('#cover').classList.add('sampul-lengkung');
      $('.cover-kicker').hidden = true; // the arch photo leads; no capital kicker
    } else if (img(p.cover) && !adegan) {
      $('#cover').insertAdjacentHTML('afterbegin', img(p.cover, true).replace('<img ', '<img class="cover-foto" '));
      $('#cover').classList.add('ber-foto');
      // ev.sampul: 'penuh' (bawaan, nama di bawah), 'setengah' (foto separuh atas, nama di kertas), 'atas' (nama di atas foto)
      if (['setengah', 'atas'].includes(ev.sampul)) $('#cover').classList.add(`sampul-${ev.sampul}`);
      $('.cover-kicker').hidden = true; // the photo leads: no badge over the faces, no capital kicker
    } else if (!adegan && (tanpa || ev.monogram === true)) { $('#cover-mono').innerHTML = lencana(); $('#cover-mono').hidden = false; $('.cover-kicker').hidden = true; }
    if (img(p.hero)) { $('#hero-foto').innerHTML = bingkai(p.hero, true); // eager: it is the first thing seen after the opening
      $('#hero-foto').hidden = false; }
    else if (tanpa) { $('#hero-mono').innerHTML = monogram(); $('#hero-mono').hidden = false; }
    $('#closing-mono').innerHTML = lencana();
    // ev.turut = ['Keluarga Besar Bapak ...', ...]: "Turut mengundang", the extended family listed under the closing names (max 30)
    const turut = (Array.isArray(ev.turut) ? ev.turut : []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 30);
    if (turut.length && $('#turut')) { $('#turut').innerHTML = `<h3>Turut mengundang</h3><ul>${turut.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`; $('#turut').hidden = false; }
    const couple = (ev.couple || []).filter((c) => c && c.full_name);
    if (couple.length) {
      const ig = (h) => { const u = String(h || '').replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/.*$/, ''); return /^[A-Za-z0-9._]{1,30}$/.test(u) ? u : null; };
      $('#couple-row').innerHTML = couple.map((c) => `<article class="mempelai">${!tanpa && img(c.photo) ? `<figure class="bingkai">${bingkai(c.photo)}</figure>`
        : `<figure class="bingkai bingkai-inisial">${garis(true)}<span aria-hidden="true">${esc(([...c.full_name.trim()][0] || '').toLocaleUpperCase('id'))}</span></figure>`}
        <h3>${esc(c.full_name)}</h3>${c.parents ? `<p class="muted">${esc(c.parents)}</p>` : ''}
        ${ig(c.instagram) ? `<a class="ig" href="https://www.instagram.com/${ig(c.instagram)}/" target="_blank" rel="noopener">@${esc(ig(c.instagram))}</a>` : ''}</article>`).join('');
      $('#couple').hidden = false; $('.hero .parents').hidden = true;
    }
    latarFoto($('.sec.countdown'), p.countdown);
    latarFoto($('.sec.closing'), p.closing);
    if (tanpa) { $('.sec.countdown').classList.add('pita-gelap'); $('.sec.closing').classList.add('pita-gelap'); }
    if (img(p.venue)) $('#sched').insertAdjacentHTML('beforebegin', `<figure class="sched-foto">${img(p.venue)}</figure>`);
    // Names appear letter by letter once (screen readers get the plain names from aria-label).
    const h = $('#h-names'); h.setAttribute('aria-label', ev.names.join(' dan '));
    let i = 0;
    h.querySelectorAll('*').forEach((el) => el.setAttribute('aria-hidden', 'true'));
    const walk = (node) => [...node.childNodes].forEach((n) => {
      // letters animate one by one, but each word stays in one piece (a long name never breaks in the middle of a word)
      if (n.nodeType === 3) n.replaceWith(...n.textContent.split(/(\s+)/).filter(Boolean).map((w) => {
        if (/^\s+$/.test(w)) return document.createTextNode(w);
        const k = Object.assign(document.createElement('span'), { className: 'kata', ariaHidden: 'true' });
        k.append(...[...w].map((ch) => Object.assign(document.createElement('span'), { className: 'huruf', textContent: ch, style: `--i:${i++}`, ariaHidden: 'true' })));
        return k;
      }));
      else walk(n);
    });
    walk(h);
  }

  // ev.videos = [{ youtube: 'link atau id', title }] atau [{ src: 'https://….mp4', title }]. YouTube baru dimuat saat diketuk.
  function videos() {
    const list = (ev.videos || []).filter((v) => v && (yt(v.youtube) || safeUrl(v.src, true)));
    if (!list.length) return;
    $('#vid').innerHTML = list.map((v) => yt(v.youtube)
      ? `<figure>${ytTombol(yt(v.youtube), `Putar video ${v.title || ''}`)}${v.title ? `<figcaption>${esc(v.title)}</figcaption>` : ''}</figure>`
      : `<figure><video src="${esc(safeUrl(v.src, true))}" controls playsinline preload="metadata" width="1080" height="1920"></video>${v.title ? `<figcaption>${esc(v.title)}</figcaption>` : ''}</figure>`).join('');
    $('#vid').addEventListener('click', ytPutar);
    $('#vid').hidden = false; $('.sec.gallery').hidden = false;
  }

  // Personal check-in QR (only for guests with a code). Generated on the device by engine/qr.js: the code never leaves it.
  function qrCheckin() {
    if (!code || !ev.guest_name || !window.DK_QR) return;
    try {
      const url = `${location.origin}${location.pathname}?e=${slug}&u=${code}`;
      $('#qr').innerHTML = window.DK_QR.svg(url, { label: `QR check-in untuk ${esc(guest)}`, ...theme.qr?.svg });
      $('#qr-wrap').hidden = false;
      // theme.qr = { svg: { light, gambar }, pasang(wrap, { … }) }: the QR becomes an object of the theme's world (kereta-malam: a train ticket)
      theme.qr?.pasang?.($('#qr-wrap'), { nama: esc(guest), acara: esc(`${ev.label || jenis().label} ${ev.names.join(' & ')}`), tanggal: esc(fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })), kode: esc(code) });
    } catch (e) { console.warn(e); }
  }

  async function wishes() {
    if (mati('ucapan')) return;
    const list = $('#wish-list'), empty = $('#wish-empty');
    let tampil = []; // what is on screen now
    const render = (arr) => {
      tampil = arr;
      // attend: 'yes'|'no' dari RSVP, reply: balasan pengantin, likes: jumlah suka (kolom get_wishes, opsional)
      const suka = !live || ev.suka_ucapan === true, liked = new Set(store.get(`suka:${slug}`, []).map(String));
      const pengantin = ev.names.join(' & ');
      list.innerHTML = arr.map((w) => `<li><div class="wish-head"><b>${esc(w.name || 'Tamu')}</b>${w.attend === 'yes' ? '<span class="hadir">Hadir</span>' : w.attend === 'no' ? '<span class="hadir tidak">Tidak hadir</span>' : ''}</div>
        <p>${esc(w.text)}</p>${w.reply ? `<div class="balasan"><b>Balasan ${esc(pengantin)}</b><p>${esc(w.reply)}</p></div>` : ''}
        ${suka && w.id ? `<button type="button" class="suka" data-id="${esc(w.id)}" aria-pressed="${liked.has(String(w.id))}" aria-label="Suka ucapan dari ${esc(w.name || 'Tamu')}"><span aria-hidden="true">♥</span> <span class="n">${(+w.likes || 0) + (liked.has(String(w.id)) ? 1 : 0) || ''}</span></button>` : ''}</li>`).join('');
      if (!arr.length) empty.innerHTML = kata('kosong', { pengantin });
      empty.hidden = arr.length > 0;
    };
    const muatUcapan = async () => {
      empty.hidden = true; list.innerHTML = '<li class="muted">Memuat ucapan…</li>';
      try { render(await api.wishes()); } catch {
        list.innerHTML = ''; empty.hidden = false;
        empty.innerHTML = `${balas('Ucapannya belum sampai', 'Sinyalnya sedang lemah. Undangannya tetap bisa dibaca.')}<button type="button" class="btn btn-ghost">Muat ucapan lagi</button>`;
        empty.querySelector('button').onclick = muatUcapan;
      }
    };
    await muatUcapan();
    list.addEventListener('click', async (e) => {
      const b = e.target.closest('.suka'); if (!b || b.getAttribute('aria-pressed') === 'true') return;
      const n = b.querySelector('.n');
      b.setAttribute('aria-pressed', 'true'); n.textContent = (+n.textContent || 0) + 1;
      try { await api.like(b.dataset.id); store.set(`suka:${slug}`, [...store.get(`suka:${slug}`, []), b.dataset.id]); }
      catch { b.setAttribute('aria-pressed', 'false'); n.textContent = (+n.textContent - 1) || ''; }
    });
    // Pesan suara dari jauh: hanya bila paket Telepon Pesan Suara punya tambahan 'pesan-jauh' dan tamu punya kode.
    const tps = (ev.paket || {})['telepon-pesan-suara'];
    if (code && tps && (tps.tambahan || []).includes('pesan-jauh')) {
      const a = $('#pesan-suara'); a.href = `../../telepon-pesan-suara/jauh/?e=${slug}&u=${code}`; a.hidden = false;
    }
    diAcara();
    const f = $('#wish-form'), btn = $('#wish-btn'), err = $('#wish-err'), ta = $('#wish-text');
    if (!code || !ev.guest_name) $('#wish-name-wrap').hidden = false;
    draf.ikat($('#wish-name')); draf.ikat(ta);
    const sisa = () => { $('#wish-left').textContent = 280 - ta.value.length; };
    ta.addEventListener('input', sisa); sisa();
    f.addEventListener('submit', sekali(async () => {
      err.hidden = true;
      const name = (ev.guest_name || $('#wish-name').value).trim(), text = ta.value.trim();
      if (!name) { salah(err, 'Tulis nama Anda dulu. Kalau mau, namanya bisa disembunyikan.', $('#wish-name')); return; }
      if (text.length < 2) { salah(err, 'Ucapannya masih kosong. Satu kalimat saja sudah cukup.', ta); return; }
      btn.disabled = true; btn.textContent = 'Mengirim…';
      try {
        const anon = $('#wish-anon').checked;
        await api.wish({ name, text, anon, trap: $('#wish-web').value });
        ta.value = ''; $('#wish-left').textContent = 280; draf.set('wish-text');
        render(await api.wishes().catch(() => [{ name: anon ? null : name, text }, ...tampil])); // sent, but the list did not come back: still show it
        window.DK_SENTUH?.sukses(list.firstElementChild); segel('terkirim');
      } catch (e) { err.textContent = /dimatikan/.test(e.message) ? 'Ucapan sedang ditutup. Tulisan Anda masih tersimpan, coba lagi nanti.' : 'Gagal terkirim. Tulisan Anda masih tersimpan, periksa sinyal lalu coba lagi.'; err.hidden = false; }
      btn.disabled = false; btn.textContent = 'Kirim ucapan';
    }));
  }

  // Gambar Story IG 1080x1920 dibuat di HP tamu (canvas): kertas bertepi garis ganda, foto dalam bingkai gaya (bila boleh),
  // nama, tanggal, kota. Tema boleh menambah lukisannya lewat theme.storyHias(x, { W, H, muat, fase: 'latar' | 'depan', foto }).
  async function storyIG() {
    const ok = $('#story-ok'), b = $('#story-ig');
    b.disabled = true; b.textContent = 'Membuat gambar…'; ok.hidden = true;
    try {
      const W = 1080, H = 1920, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d');
      const cs = getComputedStyle(document.body), v = (n) => cs.getPropertyValue(n).trim();
      const disp = getComputedStyle($('#h-names')).fontFamily, body = cs.fontFamily;
      const muat = (src) => new Promise((r) => {
        const u = safeUrl(src, true) || (/^\.\.\/themes\/[\w/.-]+$/.test(src) ? src : null); if (!u) return r(null);
        const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => r(i); i.onerror = () => r(null); i.src = u;
      });
      const spasi = (px) => { if ('letterSpacing' in x) x.letterSpacing = `${px}px`; };
      await Promise.all([`400 120px ${disp}`, `italic 400 120px ${disp}`, `500 34px ${body}`, `600 46px ${body}`].map((f) => document.fonts?.load(f).catch(() => {})));
      const aksen = v('--accent') || '#7a5a2a', tinta = v('--fg') || '#222', garisW = v('--bingkai-warna') || aksen;
      x.fillStyle = v('--bg') || '#fff'; x.fillRect(0, 0, W, H);
      const p = ev.tanpa_foto === true ? {} : (ev.photos || {}), f = p.hero || p.cover;
      const foto = f ? await muat(f.src) : null;
      if (theme.storyHias) await theme.storyHias(x, { W, H, muat, fase: 'latar', foto: !!foto });
      // tepi kertas: garis ganda tipis
      x.strokeStyle = garisW; x.globalAlpha = 0.55; x.lineWidth = 3; x.strokeRect(44, 44, W - 88, H - 88);
      x.lineWidth = 1.5; x.strokeRect(60, 60, W - 120, H - 120); x.globalAlpha = 1;
      const path = new Path2D(theme.bingkai || BINGKAI), fw = 700, fh = 900, fx = (W - fw) / 2, fy = 210;
      if (foto) {
        x.save(); x.translate(fx, fy); x.scale(fw, fh); x.clip(path); x.setTransform(1, 0, 0, 1, 0, 0);
        const s = Math.max(fw / foto.width, fh / foto.height);
        x.drawImage(foto, fx + (fw - foto.width * s) / 2, fy + (fh - foto.height * s) / 2, foto.width * s, foto.height * s); x.restore();
      }
      x.save(); x.translate(fx - 16, fy - 16); x.scale(fw + 32, fh + 32); x.lineWidth = 3 / fw; x.strokeStyle = garisW; x.stroke(path); x.restore();
      x.textAlign = 'center';
      if (!foto) { x.fillStyle = aksen; x.font = `400 240px ${disp}`; x.fillText(inisial().join('&'), W / 2, fy + fh / 2 + 90, fw - 80); }
      const kota = ev.city || String((ev.schedule || [])[0]?.place || '').split(',').pop().trim();
      x.fillStyle = tinta; x.font = `500 34px ${body}`; spasi(8); x.fillText(jenis().story.toLocaleUpperCase('id'), W / 2, 1240); spasi(0);
      const miring = document.body.classList.contains('huruf-script') ? '' : 'italic ';
      x.fillStyle = aksen; x.font = `${miring}400 124px ${disp}`; x.fillText(ev.names.join(' & '), W / 2, 1400, W - 180);
      // pemisah: dua garis dan belah ketupat kecil
      x.strokeStyle = aksen; x.globalAlpha = 0.6; x.lineWidth = 2; x.beginPath();
      x.moveTo(W / 2 - 150, 1468); x.lineTo(W / 2 - 22, 1468); x.moveTo(W / 2 + 22, 1468); x.lineTo(W / 2 + 150, 1468); x.stroke();
      x.fillStyle = aksen; x.beginPath(); x.moveTo(W / 2, 1457); x.lineTo(W / 2 + 11, 1468); x.lineTo(W / 2, 1479); x.lineTo(W / 2 - 11, 1468); x.fill(); x.globalAlpha = 1;
      x.fillStyle = tinta; x.font = `600 46px ${body}`; x.fillText(fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), W / 2, 1560);
      if (kota) { x.font = `400 38px ${body}`; x.fillText(kota, W / 2, 1625); }
      if (theme.storyHias) await theme.storyHias(x, { W, H, muat, fase: 'depan', foto: !!foto });
      if (ev.is_sample) { x.fillStyle = tinta; x.globalAlpha = 0.7; x.font = `600 28px ${body}`; spasi(6); x.fillText('CONTOH', W / 2, 1800); spasi(0); x.globalAlpha = 1; }
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const file = new File([blob], `story-${slug}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: ev.names.join(' & ') }).catch(() => {}); ok.textContent = 'Di menu bagikan, pilih Instagram lalu Story.'; }
      else { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); ok.textContent = 'Gambar tersimpan di galeri. Unggah dari sana ke Story Instagram.'; }
      ok.hidden = false;
    } catch (e) { console.warn(e); ok.textContent = 'Gambar belum bisa dibuat di HP ini. Coba lagi nanti.'; ok.hidden = false; }
    b.disabled = false; b.textContent = 'Buat gambar Story IG';
  }

  function share() {
    $('#story-ig').onclick = storyIG;
    // Share via the style's preview page (/u/<style>) so WhatsApp shows that style's cover image.
    const url = new URL(`/u/${ev.style}?e=${slug}`, location.href).href;
    const kota = ev.city ? ` · ${ev.city}` : '';
    const pesan = `${ev.label || jenis().label} ${ev.names.join(' & ')}\n${fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${kota}\n\nUndangan lengkapnya bisa dibuka di sini:\n${url}`;
    $('#wa-share').href = `https://wa.me/?text=${encodeURIComponent(pesan)}`;
  }

  function music() {
    if (mati('musik')) return;
    // config.musik = { lagu: [{ src, judul, penyanyi, mulai }], pertama, volume, otomatis } (1-3 songs, set by the client).
    // The older ev.music (one file or URL) still works as a single song; without either, a theme's own tune plays.
    const cm = ev.musik && typeof ev.musik === 'object' ? ev.musik : {};
    const lagu = (Array.isArray(cm.lagu) ? cm.lagu : ev.music ? [{ src: ev.music }] : [])
      .map((l) => (typeof l === 'string' ? { src: l } : l)).filter((l) => l && safeUrl(l.src, true)).slice(0, 3);
    const b = $('#music');
    const tandai = (on) => { b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', on ? 'Jeda musik' : 'Putar musik'); };
    if (!lagu.length) {
      const m = theme.music; if (!m) return;
      b.hidden = false; let on = true;
      b.onclick = () => { on = !on; on ? m.start() : m.stop(); tandai(on); };
      document.addEventListener('visibilitychange', () => { if (on) document.hidden ? m.stop() : m.start(); });
      tandai(true); m.start(); return;
    }
    const a = new Audio(); a.preload = 'none';
    a.volume = Math.max(0.05, Math.min(1, Number(cm.volume) || 0.7));
    let i = Math.max(0, Math.min(lagu.length - 1, parseInt(cm.pertama, 10) || 0)), on = cm.otomatis !== false;
    const panel = $('#pemutar'), teks = $('#pemutar-teks'), maju = $('#pemutar-maju'), lanjut = $('#pemutar-lanjut'), lipat = $('#pemutar-lipat');
    const pasang = (n) => {
      i = (n + lagu.length) % lagu.length;
      const l = lagu[i], mulai = Math.max(0, Number(l.mulai) || 0);
      a.src = safeUrl(l.src, true);
      a.addEventListener('loadedmetadata', () => { if (mulai && mulai < a.duration) a.currentTime = mulai; }, { once: true });
      const judul = [l.judul, l.penyanyi].filter(Boolean).map(String).join(' · ');
      teks.textContent = judul || `Lagu ${i + 1}`;
      panel.classList.toggle('berjalan', !reduce && teks.scrollWidth > teks.parentElement.clientWidth);
      maju.style.transform = 'scaleX(0)';
    };
    const putar = () => a.play().then(() => tandai(true)).catch(() => { on = false; tandai(false); });
    b.onclick = () => { on = !on; on ? putar() : (a.pause(), tandai(false)); };
    a.addEventListener('timeupdate', () => { if (a.duration) maju.style.transform = `scaleX(${a.currentTime / a.duration})`; });
    a.addEventListener('ended', () => { pasang(i + 1); if (on) putar(); }); // one song loops from its start second
    lanjut.hidden = lagu.length < 2;
    lanjut.onclick = () => { pasang(i + 1); if (on) putar(); };
    const atur = (buka) => {
      lipat.setAttribute('aria-expanded', buka); lipat.setAttribute('aria-label', buka ? 'Lipat pemutar' : 'Buka pemutar');
      panel.classList.toggle('terlipat', !buka);
    };
    // The title shows for a moment, then folds away so the page (and the theme's scroll hint) stays clear.
    const lipatNanti = setTimeout(() => atur(false), 6000);
    lipat.onclick = () => { clearTimeout(lipatNanti); atur(lipat.getAttribute('aria-expanded') !== 'true'); };
    lanjut.addEventListener('click', () => clearTimeout(lipatNanti));
    document.addEventListener('visibilitychange', () => { if (!on) return; document.hidden ? a.pause() : putar(); });
    b.hidden = false; panel.hidden = false; pasang(i); tandai(on); // visible first, so the title width can be measured
    if (on) putar();
  }

  // theme.tabur = [image urls, or { svg }]: a tap anywhere outside a control scatters a handful of the theme's own blooms
  // from the finger. Stops with the motion button (.ad-diam) and never runs under prefers-reduced-motion.
  function tabur(isi) {
    const kepingan = isi.map((x) => (typeof x === 'string' ? `<img src="${esc(x)}" alt="">` : `<i>${x.svg}</i>`));
    document.addEventListener('pointerdown', (e) => {
      if (document.body.classList.contains('ad-diam') || e.target.closest('a,button,input,textarea,select,label,dialog,[role=button]')) return;
      const w = document.createElement('div'); w.className = 'tabur'; w.setAttribute('aria-hidden', 'true');
      w.style.cssText = `left:${e.clientX}px;top:${e.clientY}px`;
      w.innerHTML = Array.from({ length: 8 }, (_, i) => kepingan[i % kepingan.length].replace(/^<(\w+)/, `<$1 style="--a:${i * 45 + Math.random() * 30}deg;--d:${50 + Math.random() * 55}px"`)).join('');
      document.body.append(w); setTimeout(() => w.remove(), 1400);
    }, { passive: true });
  }

  // Optional explorable board (theme.hub): drawn objects on the theme's art jump to existing sections.
  // From the event day on: the guestbook (Buku Tamu) of the same event, with the guest code so the name fills itself.
  // (The camera, QR Digicam, starts only from the QR on the table or TV, by design.)
  function diAcara() {
    const hari = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ev.timezone || 'Asia/Makassar' }).format(d);
    const box = $('#di-acara');
    if (!box || !ev.date || hari(new Date()) < hari(new Date(ev.date)) || !((ev.paket || {})['buku-tamu-digital'] || ev.is_sample)) return;
    const q = new URLSearchParams({ e: slug, ...(code ? { u: code } : {}) });
    box.innerHTML = `<p class="di-acara-judul">Di hari acara</p><a class="btn btn-ghost" href="../../buku-tamu-digital/tulis/?${q}">Tulis ucapan di buku tamu</a>`;
    box.hidden = false;
  }

  function hub() {
    const h = theme.hub;
    if (!h) return;
    const board = $('#hub-board'), back = $('#to-hub'), seen = new Set();
    const target = (t) => { const el = $(`.sec.${t}`); return el && !el.hidden ? el : null; };
    if (h.title) $('#h-hub').textContent = h.title;
    if (h.hint) $('#hub-hint').textContent = h.hint;
    board.innerHTML = `<img src="../themes/${ev.style}/${h.art}" alt="${esc(h.alt || '')}">` + h.spots.filter((s) => target(s.to)).map((s) =>
      `<button type="button" class="hub-spot" data-to="${s.to}" style="left:${s.x}%;top:${s.y}%;width:${s.w}%;height:${s.h}%"><span class="hub-tag">${esc(s.label)}</span></button>`).join('');
    board.addEventListener('click', (e) => {
      const b = e.target.closest('.hub-spot'); if (!b) return;
      seen.add(b.dataset.to); b.classList.add('seen'); b.setAttribute('aria-label', `${b.textContent} (sudah dibuka)`);
      back.hidden = false;
      target(b.dataset.to).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    });
    back.addEventListener('click', (e) => { e.preventDefault(); $('#hub').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); });
    $('#hub').hidden = false;
  }

  // config.film = { src }: the couple's own short film instead of the theme's opening. Never a dead end: no picture within 5 s,
  // 3 s without progress, or 40 s in total, and the guest simply goes in.
  function filmSendiri(stage, src) {
    return new Promise((done) => {
      stage.innerHTML = '<div class="film-sendiri"><video playsinline preload="auto"></video><p role="status">Sebentar ya, sedang dibuka</p><button type="button" class="btn">Lewati</button></div>';
      const v = stage.querySelector('video'), mulai = performance.now(); let detik = 0, gerak = mulai;
      const jaga = setInterval(() => { const t = performance.now(); if (v.currentTime > detik) { detik = v.currentTime; gerak = t; stage.querySelector('p').hidden = true; }
        if (t - gerak > (detik ? 3000 : 5000) || t - mulai > 40000) tutup(); }, 200);
      const tutup = () => { clearInterval(jaga); v.pause(); v.removeAttribute('src'); done(); };
      v.onended = v.onerror = stage.querySelector('button').onclick = tutup;
      v.src = src;
      v.play().catch((e) => { if (e.name === 'NotAllowedError') { v.muted = true; v.play().catch(tutup); } }); // sound refused: play silently
    });
  }

  async function open() {
    $('#open').disabled = true;
    api.hitungBuka?.();
    const stage = $('#stage');
    const film = safeUrl(ev.film?.src);
    if (!reduce && !mati('film') && (film || theme.open)) { stage.hidden = false; try { await (film ? filmSendiri(stage, film) : theme.open(stage, ev, guest)); } catch {} }
    stage.hidden = true; stage.innerHTML = '';
    $('#cover').hidden = true; $('#main').hidden = false;
    theme.decorate?.($('#main'), ev);
    // corner controls step aside while scrolling down (they sat on headings and text), return on scroll up or near the top
    let yLama = scrollY; addEventListener('scroll', () => { const y = scrollY; if (Math.abs(y - yLama) > 6) { document.body.classList.toggle('kendali-minggir', y > yLama && y > 140); yLama = y; } }, { passive: true });
    if (theme.hias) hiasKit(theme.hias);
    if (theme.tabur?.length && !reduce) tabur(theme.tabur);
    $('#main').focus({ preventScroll: true }); scrollTo(0, 0); pasNama();
    music();
  }

  // theme.layar = 'belah': on wide screens (>=1024px, CSS) a pinned left pane holds the couple photo, monogram, names, date;
  // the invitation scrolls in the right column. Phones never see the pane.
  function belah() {
    const p = ev.tanpa_foto === true ? {} : (ev.photos || {}), f = p.cover || p.hero, src = f && safeUrl(f.src, true);
    const tgl = fmtDate(ev.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    document.body.classList.add('layar-belah');
    $('#main').insertAdjacentHTML('beforebegin', `<aside class="belah-kiri" aria-hidden="true">
      ${src ? `<img class="belah-foto" src="${esc(src)}" alt="" style="object-position:${esc(f.pos || '50% 40%')}">` : ''}
      <div class="belah-isi"><div class="belah-mono">${inisial().map(esc).join('<i>&amp;</i>')}</div>
      <p class="belah-label">${esc(ev.label || jenis().label)}</p><p class="belah-nama">${ev.names.map(esc).join('<span>&amp;</span>')}</p>
      <p class="belah-tgl">${esc(tgl)}${ev.city ? ` · ${esc(ev.city)}` : ''}</p></div></aside>`);
  }
  // Mix and match (racik): ev.racik = { palet: {bg,fg,accent,card}, huruf: {judul,isi}, bingkai, sampul, tombol, kartu, hitung, menu }
  // changes colours, fonts and element styles on top of any theme. Sample invitations also accept ?racik=<base64 JSON>
  // so the catalog page (racik/) can preview combinations. Every value is checked against a fixed list or a hex pattern.
  const RACIK = {
    bingkai: { lengkung: 'M0 1V.34C0 .15.22 0 .5 0S1 .15 1 .34V1Z', kubah: 'M.5 0C.6 .1.93 .22 1 .44V1H0V.44C.07 .22.4 .1.5 0Z',
      oval: 'M.5 0C.78 0 1 .22 1 .5S.78 1 .5 1 0 .78 0 .5.22 0 .5 0Z', persegi: 'M0 0H1V1H0Z',
      'persegi-bulat': 'M.08 0H.92Q1 0 1 .08V.92Q1 1 .92 1H.08Q0 1 0 .92V.08Q0 0 .08 0Z' },
    sampul: ['penuh', 'setengah', 'atas', 'lengkung'], tombol: ['pil', 'kotak', 'garis'], kartu: ['kertas', 'kaca', 'garis', 'bayang'], hitung: ['kotak', 'pil', 'besar'],
  };
  async function racik() {
    let r = ev.racik && typeof ev.racik === 'object' ? ev.racik : {};
    const q = qs.get('racik');
    if (q && (ev.is_sample || !live)) { try { r = { ...r, ...JSON.parse(decodeURIComponent(escape(atob(q.replace(/-/g, '+').replace(/_/g, '/'))))) }; } catch {} }
    if (!Object.keys(r).length) return;
    const HEX = /^#[0-9a-f]{6}$/i, b = document.body;
    const p = r.palet || {};
    ['bg', 'fg', 'accent', 'card'].forEach((k) => { if (HEX.test(p[k] || '')) b.style.setProperty(`--${k}`, p[k]); });
    if (HEX.test(p.fg || '')) { b.style.setProperty('--muted', `color-mix(in srgb,${p.fg} 68%,${HEX.test(p.bg || '') ? p.bg : '#fff'})`); b.style.setProperty('--line', `color-mix(in srgb,${p.fg} 14%,transparent)`); }
    if (HEX.test(p.bg || '')) { const m = $('meta[name="theme-color"]'); if (m) m.content = p.bg; }
    const FONT = /^[A-Za-z0-9 ]{2,40}$/, h = r.huruf || {};
    const fam = [h.judul, h.isi].filter((f) => FONT.test(f || ''));
    if (fam.length) {
      await sabar(load('link', { rel: 'stylesheet', href: `https://fonts.googleapis.com/css2?${[...new Set(fam)].map((f) => `family=${f.replace(/ /g, '+')}:wght@400;500;600`).join('&')}&display=swap` }).catch(() => {}));
      if (FONT.test(h.judul || '')) b.style.setProperty('--font-display', `'${h.judul}',Georgia,serif`);
      if (FONT.test(h.isi || '')) b.style.setProperty('--font-body', `'${h.isi}',system-ui,sans-serif`);
    }
    if (RACIK.bingkai[r.bingkai]) theme.bingkai = RACIK.bingkai[r.bingkai];
    if (RACIK.sampul.includes(r.sampul)) ev.sampul = r.sampul;
    ['tombol', 'kartu', 'hitung'].forEach((k) => { if (RACIK[k].includes(r[k])) b.classList.add(`racik-${k}-${r[k]}`); });
    if (r.menu === true || r.menu === 'ya') theme.navBawah = true;
    if (r.menu === false || r.menu === 'tidak') theme.navBawah = false;
  }
  // theme.hias = { ronce, buket, siluet: [..], kertas: true }: the Keraton Jawa panel kit for any theme (the patokan).
  // ronce hangs from both top corners, a bouquet blooms at every panel joint (alternating sides, opens when seen),
  // a faint silhouette sits at the foot of each panel, and panels become paper cards. All URLs are the theme's own art.
  function hiasKit(h) {
    const ok = (u) => typeof u === 'string' && /^\.\.\/(themes|hiasan)\/[\w/.-]+\.webp$/.test(u);
    const main = $('#main'), b = document.body;
    b.classList.add('hk-aktif'); if (h.kertas !== false) b.classList.add('hk-kertas');
    if (ok(h.ronce) && !$('.hk-ronce')) b.insertAdjacentHTML('beforeend', `<div class="hk-ronce" aria-hidden="true"><img src="${h.ronce}" alt=""><img src="${h.ronce}" alt=""></div>`);
    const sil = (h.siluet || []).filter(ok);
    const io = 'IntersectionObserver' in window && new IntersectionObserver((l) => l.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('hk-buka'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -10% 0px' });
    [...main.querySelectorAll('.sec')].filter((s) => !s.hidden && !s.classList.contains('hero')).forEach((s, i) => {
      if (sil.length && !s.querySelector('.hk-siluet')) s.insertAdjacentHTML('afterbegin', `<i class="hk-siluet hk-siluet-${i % 2 ? 'ka' : 'ki'}" style="--m:url(${sil[i % sil.length]})" aria-hidden="true"></i>`);
      if (ok(h.buket) && i && !s.querySelector('.hk-buket')) {
        s.insertAdjacentHTML('beforeend', `<img class="hk-buket hk-buket-${i % 2 ? 'ka' : 'ki'}" src="${h.buket}" alt="" aria-hidden="true" loading="lazy">`);
        const el = s.querySelector('.hk-buket'); if (io) io.observe(el); else el.classList.add('hk-buka');
      }
    });
  }
  // theme.navBawah = true: a labelled bar at the bottom (Mempelai, Acara, RSVP, Kado, Ucapan) for long invitations.
  // Only sections that are shown get a tab; the bar appears once the invitation is open (CSS: body:has(#main:not([hidden]))).
  function navBawah() {
    const T = [['#couple', 'Mempelai'], ['.sec.schedule', 'Acara'], ['.sec.rsvp', 'RSVP'], ['#gift-sec', 'Kado'], ['.sec.wishes', 'Ucapan']]
      .map(([q, l]) => [$(q), l]).filter(([s]) => s && !s.hidden);
    if (T.length < 3) return;
    T.forEach(([s], i) => { if (!s.id) s.id = `bagian-${i}`; });
    document.body.classList.add('ada-nav-bawah');
    document.body.insertAdjacentHTML('beforeend', `<nav class="nav-bawah" aria-label="Bagian undangan">${T.map(([s, l]) => `<a href="#${s.id}">${esc(l)}</a>`).join('')}</nav>`);
  }
  // ev.siaran = { url, label }: a "watch the live stream" card at the end of the schedule (YouTube, Instagram, Zoom link).
  function siaran() {
    const s = ev.siaran, u = s && safeUrl(s.url);
    if (!u) return;
    $('#sched')?.insertAdjacentHTML('beforeend', `<article class="card siaran"><h3>Siaran langsung</h3><p>${esc(s.label || 'Untuk keluarga dan sahabat yang belum bisa hadir.')}</p>
      <a class="btn btn-ghost" href="${esc(u)}" target="_blank" rel="noopener">Tonton siaran</a></article>`);
  }
  // theme.pemutar = 'piringan': the round music button becomes a small vinyl record with a tonearm; it spins while music plays.
  function piringan() {
    document.body.classList.add('pemutar-piringan');
    $('#music').innerHTML = '<span class="vinil" aria-hidden="true"><i></i></span><span class="vinil-lengan" aria-hidden="true"></span>';
  }
  // Long names never run off the screen: the font shrinks until the longest word fits its line (cover, hero, closing).
  // Runs when each screen becomes visible and again after a rotation or a text-size change.
  // Client layer (skill 4A): a cover designed for this couple alone (one whole picture exported from Canva, stored in the
  // event's own storage) replaces the theme's cover art. Only themes with sampulKlien: true; empty = the theme's own painting.
  // gambar_tema.sampul_ada_nama: true when the picture already shows the names (they stay for screen readers only).
  // Wax seal with the couple's initials when an RSVP or a wish is sent: the same seal the photo booth stamps
  // (produk/bersama/gerak.js), so one event feels like one brand from the invitation to the booth.
  function segel(teks) {
    const ini = (ev.names || []).map((n) => [...String(n).trim()][0] || '').filter(Boolean).map((c) => c.toLocaleUpperCase('id')).join('&');
    window.DKGerak?.segel(ini || 'dk', teks);
  }
  function sampulKlien() {
    const g = ev.gambar_tema || {}, url = typeof g.sampul === 'string' && /^(https?:\/\/|\.\.?\/|\/)[^"'<>\s]+$/.test(g.sampul) ? g.sampul : '';
    if (!theme.sampulKlien || !url) return;
    const c = $('#cover'); c.classList.add('sampul-klien'); c.classList.toggle('sampul-ada-nama', g.sampul_ada_nama === true);
    const img = Object.assign(document.createElement('img'), { className: 'sampul-klien-img', src: url, alt: '', decoding: 'async' });
    img.setAttribute('aria-hidden', 'true');
    // a picture that fails to load must not leave an empty cover: the theme's own art comes back
    img.onerror = () => { img.remove(); c.classList.remove('sampul-klien', 'sampul-ada-nama'); };
    c.prepend(img);
  }
  function pasNama() {
    document.querySelectorAll('.cover-names, #h-names, .closing-names, .ad-buka-nama, .sec.ad-pembuka h2').forEach((el) => {
      if (!el.offsetParent) return;
      el.style.fontSize = '';
      const kata = Math.max(4, ...(el.getAttribute('aria-label') || el.textContent).split(/\s+/).map((w) => [...w].length));
      // room = the parent's content box (a title that shrinks to its own text must not measure itself)
      const pa = el.parentElement, ps = getComputedStyle(pa);
      const ruang = Math.min(innerWidth - 24, pa.clientWidth - parseFloat(ps.paddingLeft) - parseFloat(ps.paddingRight));
      const muat = ruang * 0.94 / (kata * 0.6), kini = parseFloat(getComputedStyle(el).fontSize);
      if (muat < kini) el.style.fontSize = `${Math.max(18, muat).toFixed(1)}px`;
      // then measure: a word kept in one piece (.kata) must fit the line, wide display fonts need a little more room
      for (let n = 0, f = parseFloat(getComputedStyle(el).fontSize); n < 10 && f > 18
        && [...el.querySelectorAll('.kata')].some((k) => k.getBoundingClientRect().width > ruang * 0.97); n++) {
        f *= 0.93; el.style.fontSize = `${f.toFixed(1)}px`;
      }
    });
  }
  let pasT; addEventListener('resize', () => { clearTimeout(pasT); pasT = setTimeout(pasNama, 150); });
  // Short status message at the bottom of the screen (copy rekening, etc.).
  let toastT;
  function toast(teks) {
    let t = $('#toast'); if (!t) { t = Object.assign(document.createElement('p'), { id: 'toast', className: 'toast' }); t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = teks; t.classList.add('tampil'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('tampil'), 2200);
  }

  // Pintu Tamu: a locked invitation opened without a personal guest code. The theme's cover stays (names, date, art);
  // the open button gives way to (a) the shared invitation code + the guest's name, and (b) asking the couple for access.
  function pintu() {
    // A guest who already came in on this phone goes straight to their own link (stored at entry); a stale one is dropped.
    const simpan = `dk-pintu:${slug}`, keLink = (k) => { const u = new URL(location.href); u.searchParams.set('u', k); u.searchParams.delete('kepada'); location.replace(u.href); };
    try { const s = localStorage.getItem(simpan); if (s && s !== code) return keLink(s); if (s) localStorage.removeItem(simpan); } catch {}
    const inner = $('#cover .cover-inner'); if (!inner || $('#pintu')) return;
    $('#open').hidden = true; inner.querySelector('.cover-to')?.setAttribute('hidden', '');
    const wa = ev.pintu_wa && /^\d{8,15}$/.test(ev.pintu_wa) ? ev.pintu_wa.replace(/^0/, '62') : '';
    const box = Object.assign(document.createElement('div'), { id: 'pintu', className: 'pintu' });
    box.innerHTML = `<p class="pintu-judul" id="pintu-judul">Undangan ini khusus untuk tamu yang diundang</p>
      ${ev.pintu_bersama ? `<form class="pintu-form" id="pintu-masuk" novalidate>
        <label class="pintu-isian">Kode undangan<input id="pintu-kode" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="30" required></label>
        <label class="pintu-isian">Nama Anda<input id="pintu-nama" autocomplete="name" maxlength="60" required></label>
        <button type="submit" class="btn btn-primary">Masuk</button>
        <p class="pintu-pesan" role="alert" hidden></p></form>
        <p class="pintu-atau"><span>belum punya kode?</span></p>` : `<p class="pintu-teks">Link ini belum terdaftar. Minta izin, nanti pengantin mengirim link undangan untuk Anda.</p>`}
      <button type="button" class="btn pintu-buka-minta" id="pintu-buka-minta" aria-expanded="false" aria-controls="pintu-minta">Minta izin ke pengantin</button>
      <form class="pintu-form" id="pintu-minta" hidden novalidate>
        <label class="pintu-isian">Nama Anda<input id="pintu-m-nama" autocomplete="name" maxlength="60" required></label>
        <label class="pintu-isian">Nomor WhatsApp<input id="pintu-m-hp" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" required placeholder="08…"></label>
        <label class="pintu-isian">Pesan untuk pengantin <small>(boleh kosong)</small><input id="pintu-m-pesan" maxlength="160" placeholder="Misalnya: teman kantor Bima"></label>
        <input class="pintu-jebak" id="pintu-m-web" tabindex="-1" autocomplete="off" aria-hidden="true">
        <button type="submit" class="btn btn-primary">Kirim permintaan</button>
        <p class="pintu-pesan" role="alert" hidden></p></form>
      <div class="pintu-terkirim" id="pintu-terkirim" hidden><p class="ok" role="status"></p>${wa ? '<a class="btn" id="pintu-wa" target="_blank" rel="noopener">Kabari lewat WhatsApp</a>' : ''}</div>`;
    inner.append(box);
    box.addEventListener('input', (e) => { const m = e.target.form?.querySelector('.pintu-pesan'); if (m) m.hidden = true; }); // an old error never sits under a fixed field
    const salah = (f, teks) => { const m = f.querySelector('.pintu-pesan'); m.textContent = teks; m.hidden = false; };
    const pesanGagal = (e) => (navigator.onLine === false || /abort|fetch|offline/i.test(e.message) ? 'Sinyal lemah. Coba lagi sebentar.' : e.message.replace(/^.*?:\s*/, '').slice(0, 140));
    const fm = $('#pintu-masuk');
    if (fm) fm.onsubmit = async (e) => {
      e.preventDefault();
      const kode = $('#pintu-kode').value.trim(), nama = $('#pintu-nama').value.replace(/\s+/g, ' ').trim(), b = fm.querySelector('button');
      if (!kode) return salah(fm, 'Tulis kode undangan dari pengantin.');
      if (nama.length < 2) return salah(fm, 'Tulis nama Anda.');
      b.disabled = true; fm.querySelector('.pintu-pesan').hidden = true;
      try {
        const k = await api.pintuMasuk(kode, nama);
        if (!k) { salah(fm, 'Kode undangan salah. Periksa lagi pesan dari pengantin.'); return; }
        if (k === 'demo') { ev.guest_name = guest = nama; box.remove(); $('#open').hidden = false; inner.querySelector('.cover-to')?.removeAttribute('hidden'); bind(); photos(); schedule(); countdown(); gift(); rsvp(); qrCheckin(); wishes(); tutupBagian(); share(); extras(); hub(); $('#open').addEventListener('click', open); $('#open').focus(); return; }
        try { localStorage.setItem(simpan, k); } catch {}
        keLink(k);
      } catch (err) { salah(fm, pesanGagal(err)); } finally { b.disabled = false; }
    };
    const bm = $('#pintu-buka-minta'), mf = $('#pintu-minta');
    bm.onclick = () => { mf.hidden = !mf.hidden; bm.setAttribute('aria-expanded', String(!mf.hidden)); if (!mf.hidden) { $('#pintu-m-nama').value ||= $('#pintu-nama')?.value || kepada; $('#pintu-m-nama').focus(); } };
    mf.onsubmit = async (e) => {
      e.preventDefault();
      const name = $('#pintu-m-nama').value.replace(/\s+/g, ' ').trim(), phone = $('#pintu-m-hp').value.trim(), note = $('#pintu-m-pesan').value.trim(), b = mf.querySelector('button');
      if (name.length < 2) return salah(mf, 'Tulis nama Anda.');
      if (phone.replace(/\D/g, '').length < 9) return salah(mf, 'Tulis nomor WhatsApp yang aktif.');
      b.disabled = true; mf.querySelector('.pintu-pesan').hidden = true;
      try {
        await api.pintuMinta({ name, phone, note, trap: $('#pintu-m-web').value });
        mf.reset(); mf.hidden = true; bm.hidden = true; fm && (fm.hidden = true); box.querySelector('.pintu-atau')?.setAttribute('hidden', '');
        const t = $('#pintu-terkirim'); t.hidden = false;
        t.querySelector('.ok').textContent = `Terima kasih, ${name}. Permintaan sudah sampai ke pengantin. Link undangan akan dikirim lewat WhatsApp setelah disetujui.`;
        const w = $('#pintu-wa'); if (w) w.href = `https://wa.me/${wa}?text=${encodeURIComponent(`Halo, saya ${name}. Saya baru minta izin membuka undangan ${(ev.names || []).join(' & ')}.${note ? ` (${note})` : ''}`)}`;
      } catch (err) { salah(mf, pesanGagal(err)); } finally { b.disabled = false; }
    };
  }

  // Kunci: this personal link is already open on as many phones as the couple allows. The guest writes a name; the couple decides.
  function pintuHp() {
    const inner = $('#cover .cover-inner'); if (!inner) return;
    $('#open').hidden = true;
    const pengantin = (ev.names || []).join(' & ') || 'pengantin', box = Object.assign(document.createElement('div'), { id: 'pintu', className: 'pintu' });
    const judul = (j, t) => box.replaceChildren(Object.assign(document.createElement('p'), { className: 'pintu-judul', textContent: j }), Object.assign(document.createElement('p'), { className: 'pintu-teks', textContent: t }));
    const lagi = () => { const b = Object.assign(document.createElement('button'), { type: 'button', className: 'btn btn-primary', textContent: 'Cek lagi' }); b.onclick = () => location.reload(); box.append(b); };
    const gambar = (status) => {
      if (status === 'menunggu') { judul('Permintaan terkirim', `Tunggu izin dari ${pengantin}. Setelah diizinkan, buka lagi link yang sama.`); return lagi(); }
      if (status === 'ditolak') return judul('Belum bisa dibuka', `Undangan ini khusus untuk ${guest}. Hubungi ${pengantin} kalau kalian juga diundang.`);
      judul('Minta izin membuka', `${ev.hp_dibuka ? `Link ini sudah dibuka di ${ev.hp_dibuka} HP.` : 'HP ini belum terdaftar.'} Kalau ini HP kalian, tulis nama supaya ${pengantin} bisa mengizinkan.`);
      const f = Object.assign(document.createElement('form'), { className: 'pintu-form', noValidate: true });
      f.innerHTML = '<label class="pintu-isian">Nama kalian<input id="pintu-siapa" autocomplete="name" maxlength="60" required></label><p class="pintu-pesan" role="alert" hidden></p><button type="submit" class="btn btn-primary">Minta izin</button>';
      const m = f.querySelector('.pintu-pesan'), b = f.querySelector('button'), salah = (t) => { m.textContent = t; m.hidden = false; };
      f.oninput = () => { m.hidden = true; };
      f.onsubmit = async (e) => {
        e.preventDefault(); if (b.disabled) return;
        const siapa = $('#pintu-siapa').value.replace(/\s+/g, ' ').trim(); if (siapa.length < 2) return salah('Tulis nama kalian dulu.');
        b.disabled = true; m.hidden = true;
        try { const r = await bukaHp(siapa); if (r.status === 'masuk') location.reload(); else gambar(r.status); }
        catch (err) { salah(navigator.onLine === false || /abort|fetch|offline/i.test(err.message) ? 'Sinyal lemah. Coba lagi sebentar.' : err.message.slice(0, 140)); } finally { b.disabled = false; }
      };
      box.append(f);
    };
    box.setAttribute('aria-live', 'polite'); inner.append(box); gambar(ev.hp_status);
  }

  async function boot() {
    if (!$('#failed').hidden) return; // a needed file did not arrive (guard in u/index.html): "Coba lagi" is already on screen
    try {
      if (!slug) throw new Error('no slug');
      ev = await api.event();
      buangMati();
      Object.assign(ev, window.DK_JADWAL(ev, ev.guest_group)); // the database already hides other groups' items; this covers demos and an older database
      guest = ev.guest_name || kepada || 'Tamu Undangan';
      if (code && ev.guest_name) store.set(`dk-tamu:${slug}`, code); // undangan-digital/kembali/ sends the guest back to this personal link
      if (kepada && !ev.guest_name) ['#rsvp-name', '#wish-name', '#gift-name'].forEach((q) => { const i = $(q); if (i && !i.value) i.value = kepada; });
      applyTheme();
      const siapa = $('#muat-siapa'), [ket, nama] = siapa.children;
      ket.textContent = ev.guest_name || kepada ? 'Undangan untuk' : ev.label || jenis().label; nama.textContent = ev.guest_name || kepada || ev.names.join(' & ');
      siapa.hidden = false;
      const muatTema = async () => {
        await load('link', { rel: 'stylesheet', href: `../themes/${ev.style}/theme.css` });
        await load('script', { src: `../themes/${ev.style}/theme.js` });
      };
      await muatTema().catch(async (e) => { // a deleted style (404, not a weak signal): show the event in Gebyok Asri with that theme's own colours
        if ((await fetch(`../themes/${ev.style}/theme.css`, { method: 'HEAD' }).catch(() => null))?.status !== 404) throw e;
        document.body.classList.remove(`theme-${ev.style}`); document.documentElement.removeAttribute('style');
        ev.style = 'gebyok-asri'; ev.theme = {};
        applyTheme(); await muatTema();
      });
      await window.UNDANGAN_TUNGGU; // optional: a theme may load a shared base first (engine/film.js)
      theme = window.UNDANGAN_THEME || {};
      theme.siap?.(ev); // optional: a theme may prepare heavy work (e.g. drawing the strip) while the guest reads the cover
      await racik();
      // Layered scenes, particles, scroll reveal (engine/adegan.js); styles without pictures keep their look.
      if (window.DK_ADEGAN) await window.DK_ADEGAN.pasang(ev, theme).catch((e) => console.warn(e));
      if (theme.fonts) await sabar(load('link', { rel: 'stylesheet', href: theme.fonts }).catch(() => {}));
      // ev.huruf === 'script': nama + judul bagian memakai huruf tulisan tangan milik gaya (theme.script) atau bawaan.
      if (ev.huruf === 'script') {
        const sc = theme.script || { family: 'Great Vibes', url: 'https://fonts.googleapis.com/css2?family=Great+Vibes&display=swap' };
        await sabar(load('link', { rel: 'stylesheet', href: sc.url }).catch(() => {}));
        document.documentElement.style.setProperty('--font-script', `'${sc.family}',cursive`);
        document.body.classList.add('huruf-script');
      }
      await sabar(document.fonts?.ready);
      if (ev.pintu_terkunci) { try { bind(); } catch (e) { console.warn(e); } } // locked: only the cover's names and date exist
      else { bind(); photos(); schedule(); countdown(); gift(); rsvp(); qrCheckin(); wishes(); tutupBagian(); share(); extras(); hub(); }
      if (kalimat('buka') || theme.openLabel) $('#open').textContent = kalimat('buka') || theme.openLabel;
      theme.cover?.($('#cover'), ev);
      sampulKlien();
      if (theme.layar === 'belah') belah();
      if (theme.navBawah) navBawah();
      siaran();
      if (theme.pemutar === 'piringan') piringan();
      $('#contoh').hidden = !ev.is_sample && !lihatDraf; if (lihatDraf) $('#contoh').textContent = 'BELUM TERBIT';
      tutupMuat(); $('#cover').hidden = false; pasNama();
      if (ev.hp_kunci) pintuHp(); else if (ev.pintu_terkunci) pintu(); else $('#open').addEventListener('click', open);
    } catch (e) {
      console.warn(e);
      $('#loading').hidden = true; $('#failed').hidden = false;
      // a wrong address is not a weak signal: say so, with the picture shared by every Kenari page (bersama/gagal.js)
      if (/^(not found|no slug)$/.test(e.message)) {
        try {
          await Promise.all([load('link', { rel: 'stylesheet', href: '../../bersama/gagal.css' }), load('script', { src: '../../bersama/gagal.js' })]);
          window.DK_GAGAL($('#failed'), { judul: 'Undangannya tidak ketemu', ket: 'Alamatnya mungkin terpotong saat disalin. Buka lagi dari pesan yang kalian terima, atau minta tautannya sekali lagi ke pengantin.', ulang: true, taman: true });
        } catch (x) { console.warn(x); }
      }
    }
  }
  // the loading screen melts into the cover instead of vanishing
  function tutupMuat() {
    const m = $('#loading');
    if (reduce) { m.hidden = true; return; }
    m.classList.add('pergi'); setTimeout(() => { m.hidden = true; }, 520);
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
})();
