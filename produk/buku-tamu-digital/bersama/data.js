// Lapisan data bersama Buku Tamu Digital.
// LIVE (undangan-digital/config.js terisi): semua lewat RPC Supabase (submit_wish milik Undangan + gb_* di supabase/guestbook.sql).
// DEMO (config kosong): acara dari undangan-digital/events/<slug>.json, ucapan di localStorage browser ini.
//   Ucapan dari halaman undangan (localStorage wish:<slug>) ikut tampil, persis seperti satu tabel `wishes` di mode live.
window.BT = (() => {
  const U = '../../undangan-digital/';
  const qs = new URLSearchParams(location.search);
  const slug = (qs.get('e') || '').replace(/[^a-z0-9-]/gi, '').toLowerCase();
  const key = (qs.get('k') || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
  const device = (qs.get('d') || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);   // kode perangkat tablet acara
  // kode tamu undangan (?u=): nama terisi sendiri & ucapan tercatat atas nama tamu itu (Pintu Tamu menolak ucapan tanpa kode)
  // Ingatan HP tamu (bersama/tamu.js, DK_TAMU): kode undangan & kamera dari pintu lain. Tidak di tablet kiosk (dipakai bergantian).
  const ingat = !qs.has('kiosk') && window.DK_TAMU ? DK_TAMU.baca(slug) : {};
  const tamuKode = (qs.get('u') || ingat.u || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 16) || null;
  // QR Digicam (?dc=): kode kamera acara, untuk tautan/QR 'Foto pakai kamera acara' (kodenya sudah tercetak di meja tamu)
  const kameraKode = (qs.get('dc') || ingat.dc || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
  const cfg = window.UNDANGAN_CONFIG || {};
  // ?demo=1 = mockup uji coba: data contoh di browser ini saja, walau config.js sudah tersambung ke Supabase live.
  const demoParam = qs.get('demo') === '1';
  const live = !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY) && !demoParam;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 19. Dua bahasa per acara: events.config.guestbook.bahasa = "en" (atau "id+en" = tamu bisa memilih). ?lang=en untuk mencoba.
  let lang = ((qs.get('lang') || '').match(/^(id|en)$/) || [])[1] || (() => { try { return localStorage.getItem('gb-lang'); } catch { return null; } })() || 'id';
  const DICT = {
    en: {
      'Buku Tamu': 'Guest Book', 'Tulis ucapan dan doa. Nanti muncul di layar acara.': 'Write your wishes. They will appear on the event screen.',
      'Nama': 'Your name', 'Ucapan': 'Your wish', 'karakter tersisa': 'characters left', 'Sembunyikan nama saya di layar': 'Hide my name on screen',
      'Kirim ucapan': 'Send wish', 'Mengirim…': 'Sending…', 'Terima kasih!': 'Thank you!', 'Tulis ucapan lagi': 'Write another wish', 'Simpan kartu ucapan': 'Save wish card', 'Asli': 'Original', 'Hangat': 'Warm', 'Pudar': 'Faded', 'Hitam putih': 'Black & white',
      'Kapsul waktu': 'Time capsule', 'Tulis': 'Write', 'Dikunci setahun': 'Locked for a year', 'Dibuka pengantin': 'Opened by the couple', 'Tidak tampil di TV.': 'Not shown on the TV.', 'Kunci di kapsul waktu': 'Seal in time capsule',
      'Pesan untuk dibuka 1 tahun lagi': 'Message to open in one year', 'Ucapan sedang terbang ke layar.': 'Your wish is flying to the screen.',
      'Tulis nama dulu.': 'Please write your name first.', 'Tulis ucapan dulu.': 'Please write your wish first.',
      'Pindai, lalu tulis ucapan': 'Scan, then write your wish', 'Pindai & foto pakai kamera acara': 'Scan & use the event camera', 'Ucapan & doa untuk': 'Wishes for', 'ucapan': 'wishes', 'tamu hadir': 'guests arrived',
      'Pilihan pengantin': "Couple's pick", 'Tamu undangan': 'Guest', 'Selamat datang': 'Welcome',
      'Minta hapus data saya': 'Ask to delete my data', 'offline': 'Offline · will send automatically when the signal is back',
      'Ambil polaroid': 'Take a polaroid', 'Boleh kami memotret kalian?': 'May we take your photo?', 'Ya, saya setuju': 'Yes, I agree', 'Tidak, kembali': 'No, go back',
      'Tulis nama & tanda tangan': 'Write your name & sign', 'Simpan ke buku tamu': 'Save to guest book', 'Hapus': 'Clear', 'Kembali': 'Back',
      'Pakai foto ini': 'Use this photo', 'Ulangi': 'Retake', 'Jepret (3 detik)': 'Snap (3 seconds)', 'Batal': 'Cancel',
    },
    id: { offline: 'Sedang offline · kiriman disimpan dan terkirim otomatis saat sinyal kembali' },
  };
  // Tulisan yang boleh diganti pemilik per acara (dasbor, tab Buku Tamu): events.config.guestbook.teks. Kunci dan batasnya sama dengan gb_atur.
  const TEKS = { ajakan: 'Tulis ucapan dan doa. Nanti muncul di layar acara.', kirim: 'Kirim ucapan', terima: 'Terima kasih!', terbang: 'Ucapan sedang terbang ke layar.', tv: 'Ucapan & doa untuk', tv_qr: 'Pindai, lalu tulis ucapan' };
  const milikku = (s) => { const k = lang === 'id' && Object.keys(TEKS).find((k) => TEKS[k] === s); return k && ev?.guestbook?.teks?.[k]; };
  const T = (s) => milikku(s) || (DICT[lang] && DICT[lang][s]) || (lang !== 'id' && DICT.id[s]) || DICT.id[s] || s;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)) } catch {} },
  };
  const load = (tag, attrs) => new Promise((ok, no) => { const el = Object.assign(document.createElement(tag), attrs); el.onload = ok; el.onerror = no; document.head.appendChild(el); });

  async function rpc(fn, args) {
    const r = await fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store',
      headers: { ...cfg.SKEMA, apikey: cfg.SUPABASE_ANON_KEY, Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`), { status: r.status });
    return r.status === 204 ? null : r.json();
  }

  // Perangkat kru: jawaban terakhir server diingat, supaya halaman tetap terbuka saat sinyal putus. Penolakan (HP dicabut) ikut diingat.
  async function rpcIngat(kunci, fn, args) {
    if (!device) return rpc(fn, args);
    try { const r = await rpc(fn, args); store.set(kunci, { r }); return r; }
    catch (e) {
      if (e.status && e.status < 500) { store.set(kunci, { tolak: e.message }); throw e; }
      const s = store.get(kunci, null); if (!s) throw e;
      if (s.tolak) throw new Error(s.tolak);
      return s.r;
    }
  }

  // Edge Function bersama r2-sign (produk/bersama/supabase/functions/r2-sign): URL unggah/lihat R2 sementara.
  async function edge(body) {
    const r = await fetch(`${cfg.SUPABASE_URL}/functions/v1/r2-sign`, {
      method: 'POST', headers: { apikey: cfg.SUPABASE_ANON_KEY, Authorization: `Bearer ${cfg.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, product: 'buku-tamu-digital', ...body }),
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error === 'BAD_CODE' ? 'Kode perangkat salah' : d.error || `HTTP ${r.status}`);
    return d;
  }

  // IndexedDB kecil (kunci -> nilai) untuk foto & antrean offline; localStorage terlalu kecil untuk gambar.
  const idb = (() => {
    let dbp;
    const open = () => dbp || (dbp = new Promise((ok, no) => {
      const r = indexedDB.open('buku-tamu-digital', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    }));
    const tx = async (mode, fn) => { const db = await open(); return new Promise((ok, no) => { const t = db.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }); };
    return {
      get: (k) => tx('readonly', (st) => st.get(k)), set: (k, v) => tx('readwrite', (st) => st.put(v, k)),
      del: (k) => tx('readwrite', (st) => st.delete(k)), keys: (pre) => tx('readonly', (st) => st.getAllKeys()).then((ks) => ks.filter((k) => String(k).startsWith(pre))),
    };
  })();
  const blobUrl = (b) => new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b); });

  // Unggah JPEG ke R2 lewat r2-sign (kode perangkat). Hasil: kunci file untuk dicatat di database.
  // Kunci HP usher (QR pos): 128 bit acak, dibuat sekali di HP ini; server hanya menyimpan sha256-nya.
  function hpKunci() {
    const k = `meja-hp:${slug}:${device}`; let v = store.get(k, null);
    if (!/^[a-f0-9]{32}$/.test(v || '')) { v = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store.set(k, v); }
    return v;
  }
  async function upload(blob, extra = {}) {
    const up = await edge({ mode: 'put', code: device, ext: 'jpg', size: blob.size, ...extra });
    const r = await fetch(up.url, { method: 'PUT', headers: { 'content-type': up.headers['content-type'] }, body: blob });
    if (!r.ok) throw new Error(`Unggah gagal (${r.status})`);
    return up.key;
  }

  // ---------- acara ----------
  let ev;
  async function event() {
    if (!slug) throw new Error('no slug');
    if (live) { ev = await rpcIngat(`acara:${slug}`, 'get_event', { p_slug: slug, p_code: tamuKode }); if (!ev) throw new Error('not found'); }
    else {
      // Dengan server: file JSON undangan. Dibuka klik dua kali (file://): salinan contoh di contoh.js.
      ev = await fetch(`${U}events/${slug}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!ev && window.BT_CONTOH?.[slug]) ev = JSON.parse(JSON.stringify(window.BT_CONTOH[slug]));
      if (!ev) throw new Error('not found');
    }
    ev.names = ev.names || ['', ''];
    // Acara contoh: daftar tamu CONTOH tambahan supaya check-in bisa dicoba dengan banyak nama.
    if (!live && ev.is_sample) ev.demo_guests = Object.fromEntries(Object.entries({ ...api.SAMPLE_GUESTS, ...ev.demo_guests }).map(([k, g]) => [k, g.name || g]));   // contoh boleh "kode": "Nama" atau "kode": { name, grp } (sama dengan engine undangan)
    ev.guestbook = ev.guestbook || {};
    if (ev.guestbook.teks && lang === 'id') api.translate();
    return ev;
  }

  // Tema = gaya undangan (theme.css) + warna/huruf klien dari config.theme. Hasilnya juga dikembalikan untuk canvas.
  async function look(withEngine = false) {
    const style = /^[a-z0-9-]+$/.test(ev.style || '') ? ev.style : 'rumah-kenari';
    document.body.classList.add(`theme-${style}`);
    if (withEngine) await load('link', { rel: 'stylesheet', href: `${U}engine/engine.css` }).catch(() => {});
    await load('link', { rel: 'stylesheet', href: `${U}themes/${style}/theme.css` }).catch(() => {});
    // theme.js undangan tidak dijalankan di sini: ia menggambar adegan undangan. Hurufnya dimuat DK_TEMA di bawah.
    // Satu acara = satu tema (KONVENSI): warna & huruf gaya undangan jadi dasar, events.config.theme menimpanya,
    // lalu diterapkan lewat produk/bersama/tema.js (--tema-*). dasar.css menyambungkan --tema-* ke variabel halaman.
    const cs0 = getComputedStyle(document.body), sv = (n) => cs0.getPropertyValue(n).trim();
    const fam = (stack) => (stack.split(',')[0] || '').replace(/['"]/g, '').trim();
    const base = { bg: sv('--bg'), fg: sv('--fg'), accent: sv('--accent'), card: sv('--card'),
      font_display: fam(sv('--font-display')), font_body: fam(sv('--font-body')), motif: style };
    const t = window.DK_TEMA ? DK_TEMA.terapkan({ ...base, ...(ev.theme || {}) }) : null;
    // Warna pilihan pelanggan (theme.layar): teks redup & kotak isian bawaan gaya undangan bisa tak terbaca di latar baru.
    if (t && ev.theme?.layar) { document.documentElement.classList.add('bertema'); document.body.style.setProperty('--muted', DK_TEMA.campur(t.fg, t.bg, 0.2)); }
    if (t) document.documentElement.style.setProperty('--tema-di-aksen', lum(t.accent) > 0.6 ? '#1C1A19' : '#FFFFFF');
    const huruf = document.querySelector('link[data-tema-huruf]');   // fonts.ready baru berarti sesudah daftar hurufnya datang
    if (huruf && !huruf.sheet) await Promise.race([new Promise((ok) => { huruf.onload = huruf.onerror = ok; }), wait(2500)]);
    await Promise.race([document.fonts?.ready, wait(2500)]);
    // 2. Kredit "dibuat oleh dua kenari" bisa dimatikan per acara (paket premium): events.config.kredit = false.
    document.documentElement.classList.toggle('tanpa-kredit', ev.kredit === false);
    document.documentElement.lang = lang;
    offlineBadge();
    // 18. PWA: bisa dipasang ke layar utama tablet (ikon "dk") dan tetap terbuka saat offline.
    if (location.protocol.startsWith('http')) {
      if (!document.querySelector('link[rel=manifest]')) {
        document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'manifest', href: '../manifest.webmanifest' }));
        document.head.appendChild(Object.assign(document.createElement('link'), { rel: 'apple-touch-icon', href: '../ikon-dk-192.png' }));
      }
      const sw = navigator.serviceWorker;
      // Kunjungan pertama: berkas halaman ini dimuat sebelum sw.js aktif, jadi diambil sekali lagi supaya ikut tersimpan.
      if (sw && !sw.controller) sw.addEventListener('controllerchange', () => {
        for (const u of new Set([location.href, ...performance.getEntriesByType('resource').map((r) => r.name)])) if (u.startsWith(location.origin) && !u.includes('/v1/')) fetch(u).catch(() => {});
      }, { once: true });
      sw?.register('../sw.js').catch(() => {});
    }
    const cs = getComputedStyle(document.body), v = (n, d) => cs.getPropertyValue(n).trim() || d;
    const L = {
      style, bg: v('--bg', '#FFFFFF'), fg: v('--fg', '#1C1A19'), accent: v('--accent', '#8A6D3B'), card: v('--card', '#F6F3EE'),
      muted: v('--muted', '#6B6460'), fontDisplay: v('--font-display', 'Georgia, serif'), fontBody: v('--font-body', 'system-ui, sans-serif'),
    };
    L.dark = lum(L.bg) < 0.4;
    return L;
  }
  // 11. Status sinyal terlihat jelas di layar HP/tablet (TV punya penanda sendiri).
  function offlineBadge() {
    if (document.body.classList.contains('tv') || document.querySelector('.bt-offline')) return;
    const b = Object.assign(document.createElement('p'), { className: 'bt-offline', hidden: navigator.onLine });
    b.setAttribute('role', 'status');
    b.textContent = T('offline');
    document.body.appendChild(b);
    addEventListener('online', () => { b.hidden = true; });
    addEventListener('offline', () => { b.hidden = false; });
  }
  function lum(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex.length === 4 ? '#' + [...hex.slice(1)].map((c) => c + c).join('') : hex);
    if (!m) return 1;
    const n = parseInt(m[1], 16);
    return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  }

  // ---------- DEMO store ----------
  const K = { mine: `gb:${slug}`, inv: `wish:${slug}`, hidden: `gb-hidden:${slug}`, ok: `gb-ok:${slug}`, appr: `gb-approval:${slug}`,
    cap: `gb-capsule:${slug}`, chk: `gb-checkin:${slug}`, entHidden: `gb-ent-hidden:${slug}`,
    star: `gb-star:${slug}`, req: `gb-req:${slug}`, log: `gb-log:${slug}`, meja: `gb-meja:${slug}` };
  // Sama dengan gb_kasar() di guestbook.sql (versi demo).
  const KASAR = /(^|[^a-z])(anjing|anjir|anjay|bangsat|bajingan|brengsek|kontol|memek|ngentot|entot|jancok|jancuk|cuk|asu|goblok|goblog|tolol|bego|idiot|babi|tai|taik|kampret|keparat|setan|sialan|pelacur|lonte|perek|fuck|shit|bitch)([^a-z]|$)/;
  const kasar = (w) => KASAR.test(`${w.name || ''} ${w.text}`.toLowerCase());
  const demoLog = (action, target) => { const l = store.get(K.log, []); l.unshift({ actor: 'kode moderasi', action, target, at: new Date().toISOString() }); store.set(K.log, l.slice(0, 50)); };
  const demoPrivate = () => qs.get('mode') === 'private' || store.get(`mode-tamu:${slug}`, null) === 'private';
  const demoDevice = () => { if (device !== 'demo') throw new Error('Kode perangkat salah'); };
  async function demoPhotos() {
    const hidden = store.get(K.entHidden, []);
    const list = await Promise.all((await idb.keys(`foto:${slug}:`)).map((k) => idb.get(k)));
    return list.filter(Boolean).map((p) => ({ id: p.id, name: p.name, kind: p.kind || 'polaroid', r2_key: `demo:${p.id}`, url: p.data, at: p.at, hidden: hidden.includes(p.id) }))
      .sort((a, b) => a.at.localeCompare(b.at));
  }
  const capsuleDate = () => { const d = new Date(ev.date || Date.now()); d.setFullYear(d.getFullYear() + 1); return d.toISOString().slice(0, 10); };
  const hash = (s) => { let h = 5381; for (const c of s) h = (h * 33 + c.charCodeAt(0)) >>> 0; return h.toString(36); };
  function demoAll() {
    const base = Date.parse(ev.date || '2027-01-01') - 864e5;
    // Acara contoh langsung terisi ucapan CONTOH supaya TV, moderasi, buku, dan poster tidak kosong saat dicoba.
    const seed = ev.is_sample ? api.SAMPLE.map(([name, text]) => ({ name, text })) : [];
    return [
      ...[...(ev.demo_wishes || []), ...seed].map((w, i) => ({ id: `s-${i}`, name: w.name, anon: !w.name, text: w.text, at: new Date(base + i * 6e4).toISOString() })),
      ...store.get(K.inv, []).map((w) => ({ id: `u-${hash(w.text + w.at)}`, name: w.name, anon: !w.name, text: w.text, at: w.at })),
      ...store.get(K.mine, []),
    ].sort((a, b) => a.at.localeCompare(b.at));
  }
  const demoCapsules = () => [...(ev.is_sample ? api.SAMPLE_CAPSULES.map(([name, text]) => ({ name, text })) : []), ...store.get(K.cap, [])];
  const demoApproval = () => store.get(K.appr, !!ev.guestbook.approval);

  // ---------- API ----------
  const PUTUS = {
    tulis: ['Ucapannya belum bisa ditulis', 'Sinyal di sini sedang hilang. Coba lagi sebentar lagi, ya.'],
    hapus: ['Formulirnya belum terbuka', 'Internetnya terputus. Sambungkan lagi supaya permintaan kalian bisa terkirim.'],
    meja: ['Meja tamu belum tersambung', 'Cek Wi-Fi tablet ini, lalu coba lagi.'],
    checkin: ['Pintu check-in belum siap', 'Tablet ini belum mendapat internet. Cek Wi-Fi-nya, lalu coba lagi.'],
    gambar: ['Kertas gambarnya belum siap', 'Sambungkan tablet ke internet dulu, lalu coba lagi.'],
    polaroid: ['Kameranya belum siap', 'Tablet ini sedang tanpa internet. Sambungkan, lalu coba lagi.'],
    kapsul: ['Kapsulnya belum terjangkau', 'Pesannya tetap tersimpan. Cek internet kalian, lalu coba lagi.'],
    moderasi: ['Ucapan tamu belum termuat', 'Internet kalian sedang terputus. Sambungkan, lalu coba lagi.'],
    rekap: ['Rekapnya belum termuat', 'Catatan tamu tetap tersimpan. Cek internet kalian, lalu coba lagi.'],
    buku: ['Bukunya belum bisa dibaca', 'Halamannya tertahan karena internet putus. Coba lagi sebentar lagi.'],
    poster: ['Pohonnya belum bisa digambar', 'Nama tamu diambil lewat internet. Cek sambungan kalian, lalu coba lagi.'],
  };
  const api = {
    live, slug, key, device, tamuKode, kameraKode, ingat, reduce, esc, wait, store, rpc, event, look, T,
    get lang() { return lang; },
    // Pilihan bahasa untuk tamu bila acara memakai dua bahasa. Elemen [data-t] diterjemahkan dari teks Indonesianya.
    bahasa() { if (qs.get('lang')) return [lang]; const b = ev?.guestbook?.bahasa || 'id'; return b === 'id+en' ? ['id', 'en'] : [b]; },
    setLang(l) { lang = l; try { localStorage.setItem('gb-lang', l); } catch {} document.documentElement.lang = l; api.translate(); },
    translate(root = document) {
      root.querySelectorAll('[data-t]').forEach((el) => { el.dataset.t = el.dataset.t || el.textContent.trim(); });
      root.querySelectorAll('[data-t]').forEach((el) => { el.textContent = T(el.dataset.t); });
    },
    names: () => ev.names.filter(Boolean).join(' & '),
    // Sakelar pemilik (dasbor, tab Buku Tamu): events.config.guestbook.mati = { ucapan, tv, sambutan, foto, tamu, hadiah, kapsul }. Server juga menolak.
    mati: (fitur) => ev?.guestbook?.mati?.[fitur] === true,
    ditutup: (e) => /sedang dimatikan/.test(e?.message),
    // Paket yang dibeli klien: events.config.paket['buku-tamu-digital'] = { pilihan: 'tv'|'polaroid', tambahan: [...] }
    // (katalog: produk/bersama/paket.json). Tanpa paket = layanan tidak aktif, kecuali acara CONTOH (semua menyala).
    paket() {
      const p = ev?.paket?.['buku-tamu-digital'];
      if (!p) return ev?.is_sample ? { aktif: true, polaroid: true, kapsul: true, cetak: true, checkin: true, meja: true, contoh: true } : { aktif: false };
      const t = Array.isArray(p.tambahan) ? p.tambahan : [];
      return { aktif: true, pilihan: p.pilihan, polaroid: p.pilihan === 'polaroid', meja: p.pilihan === 'meja-tamu', kapsul: t.includes('kapsul'), cetak: t.includes('cetak-buku'), checkin: t.includes('checkin') };
    },
    // Layar gagal bersama (bersama/gagal.js) di #failed. wa = teks chat, hanya untuk halaman pengantin.
    blocked(judul, ket, wa, ulang) {
      // gagal.js dimuat sesudah skrip halaman; tautan tanpa kode acara gagal lebih cepat dari itu
      if (!window.DK_GAGAL && document.readyState !== 'complete') return addEventListener('load', () => api.blocked(judul, ket, wa, ulang), { once: true });
      const f = document.querySelector('#failed'); document.querySelector('#loading').hidden = true; f.hidden = false; window.DK_GAGAL(f, { judul, ket, wa, ulang }); },
    // Sinyal putus atau server galat (bisa dicoba lagi) dibedakan dari tautan/kode yang salah (judul & ket). Tiap halaman punya kalimat putusnya sendiri.
    gagal(e, judul, ket, wa) {
      console.warn(e);
      if (e instanceof TypeError || e.status >= 500) api.blocked(...(PUTUS[location.pathname.split('/').at(-2)] || PUTUS.tulis), wa, true);
      else api.blocked(judul, ket, wa);
    },

    async submit(b) {
      if (live) return rpc('submit_wish', { p_slug: slug, p_code: tamuKode, p_name: b.name, p_text: b.text, p_anon: b.anon, p_trap: b.trap || null });
      await wait(400);
      if (b.trap) return;
      const list = store.get(K.mine, []);
      list.push({ id: `d-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: b.name, anon: !!b.anon, text: b.text, at: new Date().toISOString() });
      store.set(K.mine, list.slice(-500));
    },

    // TV: { now, items:[{id,name,text,at}], hidden:[id] }
    async feed(since) {
      if (live) return rpc('gb_tv_feed', { p_slug: slug, p_since: since || null, ...(device && { p_device: device }) });
      const hidden = store.get(K.hidden, []), ok = store.get(K.ok, {}), appr = demoApproval(), star = store.get(K.star, {});
      const items = demoAll().filter((w) => !hidden.includes(w.id) && (star[w.id] || ok[w.id] || (!appr && !kasar(w))))
        .map((w) => ({ id: w.id, name: w.anon ? null : w.name, text: w.text, star: !!star[w.id], at: [star[w.id], ok[w.id], appr ? null : w.at].filter(Boolean).sort().pop() }))
        .filter((w) => !since || w.at > since).sort((a, b) => a.at.localeCompare(b.at));
      const after = since || new Date(Date.now() - 120e3).toISOString();
      const arrivals = store.get(K.chk, []).filter((c) => c.at > after);
      return { now: new Date().toISOString(), items, hidden, arrivals, hadir: store.get(K.chk, []).length };
    },

    mod: {
      async list() {
        if (live) return rpc('gb_mod_list', { p_slug: slug, p_key: key });
        if (key !== 'demo') throw new Error('Kode moderasi salah');
        const hidden = store.get(K.hidden, []), ok = store.get(K.ok, {});
        const star = store.get(K.star, {});
        return { approval: demoApproval(), items: demoAll().reverse().map((w) => ({ ...w, hidden: hidden.includes(w.id), approved: !!ok[w.id], star: !!star[w.id], kasar: kasar(w) })),
          entries: (await demoPhotos()).reverse(), capsules: demoCapsules().length, checkins: store.get(K.chk, []).length,
          requests: store.get(K.req, []).filter((r) => !r.done_at), log: store.get(K.log, []) };
      },
      async setEntry(id, action) {
        if (live) return rpc('gb_mod_set_entry', { p_slug: slug, p_key: key, p_id: id, p_action: action });
        const h = new Set(store.get(K.entHidden, [])); action === 'hide' ? h.add(id) : h.delete(id); store.set(K.entHidden, [...h]);
        demoLog(action, `polaroid ${id}`);
      },
      async requestDone(id) {
        if (live) return rpc('gb_mod_request_done', { p_slug: slug, p_key: key, p_id: id });
        const l = store.get(K.req, []), r = l.find((x) => x.id === id); if (r) r.done_at = new Date().toISOString(); store.set(K.req, l);
        demoLog('hapus-selesai', r ? `${r.name} (${r.what})` : id);
      },
      async set(id, action) {
        if (live) return rpc('gb_mod_set', { p_slug: slug, p_key: key, p_id: id, p_action: action });
        const hidden = new Set(store.get(K.hidden, [])), ok = store.get(K.ok, {});
        if (action === 'hide') hidden.add(id); if (action === 'show') hidden.delete(id);
        if (action === 'approve') ok[id] = ok[id] || new Date().toISOString(); if (action === 'unapprove') delete ok[id];
        const star = store.get(K.star, {});
        if (action === 'star') star[id] = new Date().toISOString(); if (action === 'unstar') delete star[id];
        store.set(K.hidden, [...hidden]); store.set(K.ok, ok); store.set(K.star, star);
        const w = demoAll().find((x) => x.id === id); demoLog(action, w ? `${w.name || '?'}: ${w.text.slice(0, 60)}` : id);
      },
      async approval(on) {
        if (live) return rpc('gb_mod_approval', { p_slug: slug, p_key: key, p_on: on });
        store.set(K.appr, !!on);
      },
    },

    // Buku/poster: config acara + semua ucapan yang tampil (urut waktu) + polaroid.
    async book() {
      if (live) {
        const b = await rpc('gb_book', { p_slug: slug, p_key: key });
        if (!b) throw new Error('not found');
        ev = { ...b, names: b.names || ['', ''], guestbook: b.guestbook || {} };
        await api.media(ev.entries || []).catch(() => {});
        return ev;
      }
      if (key !== 'demo') throw new Error('Kode moderasi salah');
      await event();
      const hidden = store.get(K.hidden, []);
      return { ...ev, wishes: demoAll().filter((w) => !hidden.includes(w.id)).map((w) => ({ name: w.anon ? null : w.name, text: w.text, at: w.at })),
        entries: (await demoPhotos()).filter((p) => !p.hidden) };
    },

    // Isi p.url untuk setiap foto (link lihat sementara, 1 jam). DEMO: foto sudah berupa data di perangkat ini.
    async media(entries) {
      const need = entries.filter((p) => !p.url && p.r2_key && !p.r2_key.startsWith('demo:'));
      if (live && need.length) { const { urls } = await edge({ mode: 'get', key, files: need.map((p) => p.r2_key) }); need.forEach((p) => { p.url = urls[p.r2_key]; }); }
      return entries;
    },

    // Polaroid: unggah gambar jadi (JPEG) lalu catat di database. Gagal jaringan = TypeError (antre & coba lagi).
    photo: {
      async add(blob, name, kind = 'polaroid') {
        if (live) return rpc('gb_entry_add', { p_slug: slug, p_device: device, p_guest: name, p_r2_key: await upload(blob), p_kind: kind });
        demoDevice(); await wait(500);
        const id = `p-${Date.now().toString(36)}`;
        await idb.set(`foto:${slug}:${id}`, { id, name, kind, at: new Date().toISOString(), data: await blobUrl(blob) });
        return id;
      },
      queue: {
        add: (item) => idb.set(`antre:${slug}:${Date.now()}`, item),
        list: async () => { const ks = await idb.keys(`antre:${slug}:`); return Promise.all(ks.map(async (k) => ({ k, ...(await idb.get(k)) }))); },
        done: (k) => idb.del(k),
      },
    },

    // Antrean ucapan offline di IndexedDB (KONVENSI: Hari acara). Bertahan walau browser HP ditutup.
    wishQueue: {
      add: (b) => idb.set(`antre-ucapan:${slug}:${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, b),
      list: async () => { const ks = (await idb.keys(`antre-ucapan:${slug}:`)).sort(); return Promise.all(ks.map(async (k) => ({ k, ...(await idb.get(k)) }))); },
      done: (k) => idb.del(k),
    },

    // 17. Mode kios untuk tablet: layar penuh di ketukan pertama, layar tidak mati, menu tekan-lama dimatikan.
    // Keluar: tekan lama pojok kiri atas 3 detik lalu ketik kode perangkat (?d=). Tanpa kode perangkat, cukup tekan lama.
    kiosk() {
      let off = false, hold;
      const full = () => { if (!off && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}); };
      const wake = async () => { try { await navigator.wakeLock?.request('screen'); } catch {} };
      addEventListener('pointerdown', full);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); }); wake();
      addEventListener('contextmenu', (e) => { if (!off) e.preventDefault(); });
      const zone = Object.assign(document.createElement('div'), { className: 'kiosk-exit', title: 'Tekan lama 3 detik untuk keluar (kru)' });
      zone.setAttribute('aria-hidden', 'true');
      document.body.appendChild(zone);
      zone.addEventListener('pointerdown', () => { hold = setTimeout(() => {
        const code = device ? prompt('Kode perangkat untuk keluar dari mode kios:') : '';
        if (device && (code || '').replace(/[^a-z0-9]/gi, '').toLowerCase() !== device.toLowerCase()) return;
        off = true; document.exitFullscreen?.().catch(() => {}); zone.remove();
        alert('Mode kios dimatikan. Tutup tab ini atau buka ulang halaman untuk menyalakan lagi.');
      }, 3000); });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => zone.addEventListener(ev, () => clearTimeout(hold)));
    },

    // 8. Tamu minta datanya dihapus (tanpa akun). Ditindaklanjuti dari halaman moderasi.
    async deleteRequest(b) {
      if (live) return rpc('gb_delete_request', { p_slug: slug, p_name: b.name, p_what: b.what, p_note: b.note || null, p_trap: b.trap || null });
      await wait(400); if (b.trap) return;
      const l = store.get(K.req, []); l.push({ id: `r-${Date.now().toString(36)}`, name: b.name, what: b.what, note: b.note || null, created_at: new Date().toISOString() });
      store.set(K.req, l.slice(-100));
    },

    // Kapsul waktu: pesan dikunci sampai ulang tahun pernikahan pertama.
    capsule: {
      async submit(b) {
        if (live) return rpc('gb_capsule_submit', { p_slug: slug, p_name: b.name, p_text: b.text, p_trap: b.trap || null });
        await wait(400);
        if (b.trap) return null;
        const list = store.get(K.cap, []); list.push({ name: b.name, text: b.text, at: new Date().toISOString() }); store.set(K.cap, list.slice(-300));
        return capsuleDate();
      },
      async open() {
        if (live) return rpc('gb_capsule_open', { p_slug: slug, p_key: key });
        if (key !== 'demo') throw new Error('Kode moderasi salah');
        const list = demoCapsules(), on = list.length ? capsuleDate() : null;
        const preview = qs.has('buka'), opened = on && (preview || new Date().toISOString().slice(0, 10) >= on);
        return { open_on: on, count: list.length, items: opened ? list : [], preview };
      },
    },

    // Check-in di pintu masuk dengan kode undangan tamu (atau cari nama).
    checkin: {
      // Nama dari kode undangan: fungsi yang sama dengan yang menyapa tamu di undangannya, jadi hak baca database tidak bertambah.
      async nama(code) { return live ? (await rpc('get_event', { p_slug: slug, p_code: code }))?.guest_name || null : null; },
      async search(q) {
        if (live) return rpc('gb_guest_search', { p_slug: slug, p_device: device, p_q: q, p_hp: hpKunci() });
        demoDevice();
        const done = [...store.get(K.chk, []).map((c) => c.code), ...api.meja.demoHadir()], t = q.trim().toLowerCase();
        return t.length < 2 ? [] : Object.entries(ev.demo_guests || {}).filter(([, n]) => n.toLowerCase().includes(t)).slice(0, 10)
          .map(([code, name]) => ({ code, name, checked_in: done.includes(code) }));
      },
      async go(code) {
        if (live) return rpc('gb_checkin', { p_slug: slug, p_device: device, p_code: code });
        demoDevice(); await wait(300);
        const c = String(code).toLowerCase().trim(), name = (ev.demo_guests || {})[c];
        if (!name) throw new Error('Kode tamu tidak ditemukan');
        const list = store.get(K.chk, []);
        if (list.some((x) => x.code === c)) return { name, first: false };
        list.push({ id: `c-${Date.now().toString(36)}`, code: c, name, at: new Date().toISOString() }); store.set(K.chk, list.slice(-1000));
        return { name, first: true };
      },
    },

    // Meja Penerima Tamu (pilihan "meja-tamu"): kedatangan + jumlah orang + hadiah. Data hadiah pribadi.
    // Satu kunjungan = { id, code | nama+asal, pax, hadiah: [{ id, jenis, blob?, catatan, nominal }] }, disimpan dulu di
    // IndexedDB lalu dikirim berurutan (kirim ulang aman: id dibuat tablet). DEMO: localStorage + IndexedDB perangkat ini.
    meja: {
      nominal() { return ev?.guestbook?.catat_nominal === true || (!live && !!ev?.is_sample); },
      // Pos HP usher (dari label perangkat "Pos A"), mode tamu Santai/Private, nomor hadiah terbesar pos ini. CONTOH: ?pos=A&mode=private
      async info() {
        if (live) return rpcIngat(`meja-info:${slug}:${device}`, 'gb_meja_info', { p_slug: slug, p_device: device, p_hp: hpKunci() });
        const hpDemo = store.get(`meja-hp-demo:${slug}`, qs.get('hp'));   // CONTOH: ?hp=belum|menunggu|dicabut|luar
        if (hpDemo === 'belum') throw new Error('HP belum terdaftar');
        if (hpDemo === 'menunggu') throw new Error('HP menunggu persetujuan pemilik');
        if (hpDemo === 'dicabut') throw new Error('HP ini sudah dicabut');
        if (hpDemo === 'luar') throw new Error('Di luar waktu acara');
        const pos = (qs.get('pos') || '').toUpperCase().match(/^[A-D][1-9]?$/)?.[0] || null;
        const nomor = Math.max(0, ...store.get(K.meja, []).flatMap((t) => t.hadiah).filter((h) => h.nomor?.startsWith(`${pos}-`)).map((h) => +h.nomor.split('-')[1]));
        return { pos, mode: demoPrivate() ? 'private' : 'santai', nomor };
      },
      async kirim(v) {
        if (live) {
          const c = await rpc('gb_meja_catat', { p_slug: slug, p_device: device, p_id: v.id, p_code: v.code || null, p_nama: v.code ? null : v.nama, p_asal: v.code ? null : v.asal || null, p_pax: v.pax, p_pihak: v.pihak || null, p_izin: !!v.izin, p_hp: hpKunci() });
          for (const h of v.hadiah) {
            if (h.blob && !h.r2_key) { h.r2_key = await upload(h.blob, { hp: hpKunci() }); delete h.blob; await api.meja.antre.simpan(v); }
            await rpc('gb_meja_hadiah', { p_slug: slug, p_device: device, p_id: h.id, p_checkin: c.id, p_jenis: h.jenis, p_r2_key: h.r2_key || null, p_catatan: h.catatan || null, p_nominal: h.nominal ?? null, p_nomor: h.nomor || null, p_hp: hpKunci() });
          }
          return c;
        }
        demoDevice(); await wait(300);
        if (v.code) { const n = (ev.demo_guests || {})[v.code]; if (!n) throw new Error('Kode tamu tidak ditemukan'); v.nama = n; }
        const l = store.get(K.meja, []);
        if (!v.code && demoPrivate() && !v.izin && !l.some((x) => x.id === v.id)) throw new Error('Tidak ada di daftar');
        for (const h of v.hadiah) if (h.nomor && l.some((x) => x.hadiah.some((y) => y.nomor === h.nomor && y.id !== h.id))) throw new Error('Nomor hadiah sudah dipakai');
        const awal = v.code ? l.find((x) => x.code === v.code) : null;
        let t = v.code ? l.find((x) => x.code === v.code) : l.find((x) => x.id === v.id);
        if (!t) { t = { id: v.id, code: v.code || null, nama: v.nama, asal: v.code ? null : v.asal || null, undangan: !!v.code, at: new Date().toISOString(), hadiah: [] }; l.push(t); }
        t.pax = v.pax; if (v.pihak) t.pihak = v.pihak; if (v.izin) t.izin = true; t.pos = t.pos || (qs.get('pos') || '').toUpperCase() || null;
        for (const h of v.hadiah) if (!t.hadiah.some((x) => x.id === h.id)) {
          if (h.blob) await idb.set(`meja-foto:${slug}:${h.id}`, await blobUrl(h.blob));
          t.hadiah.push({ id: h.id, jenis: h.jenis, r2_key: h.blob ? `demo:${h.id}` : null, catatan: h.catatan || null, nominal: h.nominal ?? null, nomor: h.nomor || null, at: new Date().toISOString() });
        }
        store.set(K.meja, l.slice(-2000));
        return { id: t.id, name: t.nama, first: !awal, pos_awal: awal?.pos || null, at_awal: awal?.at || null };
      },
      // Tamu undangan yang sudah tercatat (DEMO) supaya pencarian menandai "sudah hadir".
      demoHadir() { return store.get(K.meja, []).filter((x) => x.code).map((x) => x.code); },
      antre: {
        // satu kunci per Simpan: hadiah susulan untuk tamu yang sama tidak menimpa catatan yang belum terkirim
        simpan: (v) => idb.set(v.k ||= `antre-meja:${slug}:${v.id}:${v.t}`, v),
        list: async () => { const ks = await idb.keys(`antre-meja:${slug}:`); return (await Promise.all(ks.map(async (k) => { const v = await idb.get(k); return v && { ...v, k }; }))).filter(Boolean).sort((a, b) => a.t - b.t); },
        selesai: (v) => idb.del(v.k),
      },
      // Rekap untuk pengantin (kode moderasi). Foto hadiah diberi link lihat sementara.
      async rekap() {
        let r;
        if (live) r = await rpc('gb_meja_rekap', { p_slug: slug, p_key: key });
        else {
          if (key !== 'demo') throw new Error('Kode moderasi salah');
          await event();
          r = { catat_nominal: api.meja.nominal(), tamu: JSON.parse(JSON.stringify(store.get(K.meja, []))) };
          for (const t of r.tamu) for (const h of t.hadiah) if (h.r2_key?.startsWith('demo:')) h.url = await idb.get(`meja-foto:${slug}:${h.id}`);
        }
        const foto = r.tamu.flatMap((t) => t.hadiah).filter((h) => h.r2_key);
        await api.media(foto).catch(() => {});
        return r;
      },
      // HP usher mendaftar lewat QR pos lalu menunggu persetujuan pemilik. CONTOH: disetujui sendiri setelah ±4 detik.
      async daftarHp(nama) {
        if (live) return rpc('gb_hp_daftar', { p_slug: slug, p_kode: device, p_hp: hpKunci(), p_nama: nama });
        store.set(`meja-hp-demo:${slug}`, 'menunggu'); store.set(`meja-hp-demo-t:${slug}`, Date.now()); return 'menunggu';
      },
      async statusHp() {
        if (live) return rpc('gb_hp_status', { p_slug: slug, p_kode: device, p_hp: hpKunci() });
        if (store.get(`meja-hp-demo:${slug}`, null) === 'menunggu' && Date.now() - store.get(`meja-hp-demo-t:${slug}`, 0) > 4000) store.set(`meja-hp-demo:${slug}`, 'ok');
        return store.get(`meja-hp-demo:${slug}`, null) === 'ok' ? 'disetujui' : 'menunggu';
      },
      // Pengantin memilih mode tamu (kode moderasi). CONTOH: hanya diingat di perangkat ini.
      async modeTamu(mode) {
        if (live) { await rpc('gb_mod_mode_tamu', { p_slug: slug, p_key: key, p_mode: mode }); ev.guestbook = { ...(ev.guestbook || {}), mode_tamu: mode }; return mode; }
        store.set(`mode-tamu:${slug}`, mode); return mode;
      },
      // Batas simpan data meja sesudah acara (30/60/90 hari); lewat itu terhapus otomatis.
      async hapusHari(n) {
        if (live) { await rpc('gb_mod_hapus_hari', { p_slug: slug, p_key: key, p_hari: n }); ev.guestbook = { ...(ev.guestbook || {}), hapus_hari: n }; return n; }
        store.set(`hapus-hari:${slug}`, n); return n;
      },
      hapusSekarang() { return Number(live ? ev?.guestbook?.hapus_hari : store.get(`hapus-hari:${slug}`, null)) || 90; },
      modeSekarang() { return (live ? ev?.guestbook?.mode_tamu : store.get(`mode-tamu:${slug}`, null)) === 'private' ? 'private' : 'santai'; },
    },

    // Kode QR sebagai <svg>. Butuh qrcode-generator (dimuat di halaman); tanpa itu kembalikan link teks.
    qr(text) {
      if (!window.qrcode) return `<span class="qr-fallback">${esc(text)}</span>`;
      const q = window.qrcode(0, 'M'); q.addData(text); q.make();
      return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
    },
    // Serah Terima (kenangan lengkap) untuk pengantin: alamatnya bila sudah siap. Isinya tetap dikunci PIN.
    async serah() {
      if (!live) return ev?.is_sample ? 'contoh-gebyok-asri' : null;
      return rpc('gb_serah', { p_slug: slug, p_key: key }).catch(() => null);
    },
    // QR Digicam acara ini (?dc= dari dasbor): alamat kamera tamu, atau null bila paket/kode tidak ada. Contoh: kamera mode contoh.
    kamera() {
      if (!(ev?.paket?.['qr-digicam'] || ev?.is_sample) || !kameraKode) return null; // needs the camera code from the dashboard link
      const u = new URL('../../qr-digicam/index.html', location.href);
      u.search = new URLSearchParams({ e: slug, ...(kameraKode ? { k: kameraKode } : {}), ...(demoParam ? { demo: '1' } : {}) }).toString();
      return u.href;
    },
    url(page, params = {}) {
      const u = new URL(`../${page}/index.html`, location.href);
      u.search = new URLSearchParams({ e: slug, ...params, ...(demoParam ? { demo: '1' } : {}) }).toString();
      return u.href;
    },
    // Unduh tabel sebagai CSV (rekap dan catatan HP meja).
    unduhCsv(nama, baris) {
      const sel = (v) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; /* Excel runs a name typed as =FORMULA(...) */ return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const csv = '﻿' + baris.map((r) => r.map(sel).join(',')).join('\r\n');   // BOM: Excel membaca huruf Indonesia dengan benar
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), download: nama });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    },
    fmt(iso, opt) { return new Intl.DateTimeFormat('id-ID', { timeZone: ev?.timezone || 'Asia/Makassar', ...opt }).format(new Date(iso)); },
  };

  // CONTOH untuk simulasi di TV demo dan bahan jualan. Bukan data sungguhan.
  api.SAMPLE = [
    ['Tante Rina', 'Selamat menempuh hidup baru! Semoga jadi keluarga yang sakinah, mawaddah, warahmah.'],
    ['Keluarga Hasan', 'Bahagia selalu sampai kakek nenek. Doa terbaik dari kami sekeluarga.'],
    [null, 'Semoga rumah tangganya penuh tawa dan sabar yang tidak habis-habis.'],
    ['Dimas', 'Akhirnya! Selamat ya, jangan lupa traktir kami di ulang tahun pertama.'],
    ['Teman Kantor', 'Selamat berbahagia. Semoga langgeng dan selalu saling menguatkan.'],
    ['Om Budi', 'Barakallahu lakuma wa baraka alaikuma wa jama\'a bainakuma fi khair.'],
    ['Sepupu Lia', 'Kalian berdua cocok sekali. Semoga cepat dapat momongan yang lucu.'],
    ['Pak RT', 'Selamat menempuh hidup baru, semoga menjadi keluarga teladan di lingkungan.'],
    [null, 'Terima kasih sudah mengundang. Malam ini indah, seindah kalian berdua.'],
    ['Sahabat SMA', 'Dari teman sebangku jadi saksi pelaminan. Bahagia terus ya!'],
    ['Bu Guru Ani', 'Doa ibu menyertai. Saling jaga, saling sayang, saling memaafkan.'],
    ['Kak Mega', 'Selamat! Semoga setiap hari terasa seperti hari ini.'],
    ['Paman Yusuf', 'Semoga Allah memberkahi pernikahan kalian dan mengumpulkan kalian dalam kebaikan.'],
    ['Rekan Kuliah', 'Dulu ngerjain tugas bareng, sekarang ngerjain hidup bareng. Selamat!'],
    ['Keluarga Besar Samarinda', 'Selamat datang di keluarga besar kami. Bahagia selalu.'],
    [null, 'Cinta yang sabar dan tulus, semoga itu yang kalian jaga selamanya.'],
    ['Nenek', 'Cucu nenek sudah besar. Jaga satu sama lain ya, Nak.'],
    ['Tim Futsal', 'Selamat bro! Mulai sekarang izin main harus lewat satu pintu.'],
    ['Mbak Sari', 'Gaun dan dekorasinya cantik sekali, secantik pasangannya. Selamat!'],
    ['Teman Kos', 'Selamat ya! Semoga rumah barunya selalu ramai tawa.'],
    ['Om dan Tante Gunawan', 'Selamat menempuh bahtera rumah tangga. Saling percaya, saling menjaga.'],
    [null, 'Semoga kalian selalu menemukan alasan untuk saling jatuh cinta lagi.'],
    ['Adik Bungsu', 'Kakak jangan lupa main ke rumah ya. Selamat menikah!'],
    ['Sahabat Kecil', 'Dua puluh tahun berteman, hari ini aku ikut menangis bahagia.'],
  ];
  // Isi kapsul CONTOH: surat yang dibuka setahun kemudian.
  api.SAMPLE_CAPSULES = [
    ['Tante Rina', 'Setahun sudah! Siapa yang lebih sering masak? Jujur, ya.'],
    ['Dimas', 'Waktu akad, aku lihat tangan pengantin prianya gemetar. Sekarang boleh kuceritakan.'],
    ['Nenek', 'Kalau surat ini dibuka, mampirlah ke rumah. Nenek masakkan yang kalian suka.'],
    ['Sahabat SMA', 'Kalian janji mentraktir kami di ulang tahun pertama. Suratnya jadi bukti.'],
    [null, 'Foto pernikahannya sudah dipajang belum? Jangan-jangan masih di kardus.'],
  ];
  // Tamu undangan CONTOH (kode -> nama) untuk mencoba check-in.
  api.SAMPLE_GUESTS = {
    a1b2: 'Bapak Hendra & Ibu', c3d4: 'Keluarga Rahman', e5f6: 'Tante Rina', g7h8: 'Dimas & Ayu', j9k1: 'Pak RT Sudirman',
    m2n3: 'Ibu Ratna', p5q6: 'Teman Kantor (5 orang)', r7s8: 'Sahabat SMA', t9u1: 'Om Budi & Keluarga', v2w3: 'Nenek Siti',
  };
  // Ucapan CONTOH yang "datang" sendiri di layar TV demo (simulasi tamu menulis).
  api.SIM = [
    ['Tamu Contoh', 'Selamat berbahagia! Doa terbaik untuk kalian berdua.'],
    ['Keluarga Rahman', 'Semoga menjadi keluarga yang penuh berkah dan kasih sayang.'],
    [null, 'Langgeng sampai tua, ya!'],
    ['Teman SMP', 'Akhirnya nyusul juga. Selamat menempuh hidup baru!'],
    ['Bu Ratna', 'Semoga cepat diberi momongan yang soleh dan solehah.'],
    ['Sepupu Andi', 'Selamat! Kalian pasangan paling serasi malam ini.'],
    ['Rekan Kerja', 'Happy wedding! Semoga sukses dan bahagia selalu.'],
    [null, 'Terima kasih sudah berbagi kebahagiaan ini dengan kami.'],
  ];
  return api;
})();
