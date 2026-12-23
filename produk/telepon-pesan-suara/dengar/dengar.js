// Halaman dengar ulang tamu: dengar/?e=<slug>&t=<token>. Token hanya membuka pesan miliknya sendiri (get_my_message).
// LIVE: RPC get_my_message → r2-sign GET (URL sementara) → <audio>. MODE CONTOH: cari pesan di IndexedDB tablet yang sama.
(() => {
  const $ = (s) => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase(), token = q.get('t') || '';
  const SB = window.UNDANGAN_CONFIG || {};
  const live = !!(SB.SUPABASE_URL && SB.SUPABASE_ANON_KEY);
  const show = (s) => document.querySelectorAll('[data-state]').forEach((el) => (el.hidden = el.dataset.state !== s));
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  let localMsg, info = {}, audioSrc, guestName, durSec, recAt;

  async function rpc(fn, args) {
    const r = await fetch(`${SB.SUPABASE_URL}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store',
      headers: { ...SB.SKEMA, apikey: SB.SUPABASE_ANON_KEY, Authorization: `Bearer ${SB.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
    });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }
  function localFind() {
    return new Promise((res) => {
      const r = indexedDB.open('telepon-pesan-suara', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('messages', { keyPath: 'id' }).createIndex('event_slug', 'event_slug');
      r.onerror = () => res(null);
      r.onsuccess = () => {
        const g = r.result.transaction('messages').objectStore('messages').getAll();
        g.onsuccess = () => res(g.result.find((m) => m.token === token && m.event_slug === slug && !m.deleted) || null);
        g.onerror = () => res(null);
      };
    });
  }
  function head(names, theme) {
    info.names = names;
    const t = window.DK_TEMA.terapkan(theme || {});
    $('meta[name="theme-color"]').content = t.accent;
    $('#names').textContent = (names || []).join(' & ');
  }
  function ready(name, duration, at, src, mime) {
    guestName = name; durSec = duration; recAt = at; audioSrc = src;
    $('#meta').textContent = [name && `dari ${name}`, fmt(duration), at && new Date(at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })].filter(Boolean).join(' · ');
    const vid = /^video\//.test(mime || ''), p = $(vid ? '#player-video' : '#player');
    p.src = src; p.hidden = false; $(vid ? '#player' : '#player-video').hidden = true;
    show('ready');
    if (window.DK_TAMU && live) { // ingat pesan ini untuk halaman Kenangan saya
      window.DK_TAMU.catat(slug, { suara: token, nama: name });
      $('#ke-kenangan').href = window.DK_TAMU.halaman(slug, '../../'); $('#ke-kenangan').hidden = false;
    }
  }

  async function load() {
    show('loading');
    if (!/^[a-z0-9-]{3,60}$/.test(slug) || token.length < 16 || token.length > 40) { $('#fail-msg').textContent = 'Link tidak lengkap. Pindai ulang QR dari telepon acara.'; return show('fail'); }
    try {
      if (!live) {
        $('#sample').hidden = false;
        const ev = await fetch(`../../undangan-digital/events/${slug}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
        head(ev.names, { motif: ev.style, ...ev.theme });
        $('.maker').hidden = ev.kredit === false;
        localMsg = await localFind();
        if (!localMsg) return show('sending');
        return ready(localMsg.guest_name, localMsg.duration, localMsg.created_at, URL.createObjectURL(new Blob([await window.TPS_VIDEO.isi(localMsg)], { type: localMsg.mime })), localMsg.mime);
      }
      const m = await rpc('get_my_message', { p_token: token });
      // Pesan belum di server (token belum dikenal): tema & nama tetap diambil dari acaranya.
      const e = m.names ? m : (await rpc('get_event', { p_slug: slug, p_code: null }).catch(() => null)) || {};
      head(e.names, { motif: e.style, ...e.theme });
      if (!m.names) m.kredit = e.kredit;
      $('.maker').hidden = m.kredit === false;
      if (m.status === 'dihapus') return show('deleted');
      if (m.status !== 'ada') {
        // Acara CONTOH yang dicoba tanpa kode perangkat: pesannya memang hanya ada di tablet ini.
        localMsg = await localFind();
        if (!localMsg) return show('sending');
        $('#sample').hidden = false;
        return ready(localMsg.guest_name, localMsg.duration, localMsg.created_at, URL.createObjectURL(new Blob([await window.TPS_VIDEO.isi(localMsg)], { type: localMsg.mime })), localMsg.mime);
      }
      const r = await fetch(`${SB.SUPABASE_URL}/functions/v1/r2-sign`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: SB.SUPABASE_ANON_KEY },
        body: JSON.stringify({ mode: 'get', slug, key: token, product: 'telepon-pesan-suara', files: [m.r2_key] }),
      });
      if (!r.ok) throw new Error('r2');
      const { urls } = await r.json();
      ready(m.guest_name, m.duration, m.recorded_at, urls[m.r2_key], m.mime);
    } catch {
      $('#fail-msg').textContent = navigator.onLine ? 'Server sedang sibuk. Coba lagi sebentar lagi.' : 'HP Anda sedang offline. Sambungkan internet, lalu coba lagi.';
      show('fail');
    }
  }

  $('#delete').onclick = async () => {
    if (!confirm('Hapus pesan suara ini? Pengantin juga tidak akan bisa mendengarnya lagi.')) return;
    try {
      if (live && !localMsg) await rpc('delete_my_message', { p_token: token });
      else await new Promise((res, rej) => {
        const r = indexedDB.open('telepon-pesan-suara', 1);
        r.onsuccess = () => { localMsg.deleted = true; const tx = r.result.transaction('messages', 'readwrite'); tx.objectStore('messages').put(localMsg); tx.oncomplete = res; tx.onerror = rej; };
        r.onerror = rej;
      });
      if (localMsg?.video) await window.TPS_VIDEO.hapus(localMsg.id);
      $('#player').pause(); $('#player-video').pause(); show('deleted');
    } catch { alert('Belum berhasil dihapus. Periksa internet, lalu coba lagi.'); }
  };
  // ---------- Kartu gelombang suara (FITUR-200 no. 78): PNG 1080×1350 untuk WhatsApp/Instagram ----------
  async function peaks(n) {
    try {
      const buf = await fetch(audioSrc).then((r) => r.arrayBuffer());
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      const d = (await ac.decodeAudioData(buf)).getChannelData(0), step = Math.floor(d.length / n), out = [];
      for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < (i + 1) * step; j += 16) m = Math.max(m, Math.abs(d[j])); out.push(m); }
      const top = Math.max(...out) || 1; ac.close?.();
      return out.map((v) => v / top);
    } catch { // file tidak bisa dibaca (mis. izin CORS): pola tetap dari token, supaya kartu tetap bisa dibuat
      let x = [...token].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
      return Array.from({ length: n }, () => ((x = (x * 1103515245 + 12345) >>> 0) % 1000) / 1000 * 0.8 + 0.2);
    }
  }
  $('#card').onclick = async () => {
    $('#card-msg').textContent = 'Membuat kartu…';
    const cs = getComputedStyle(document.documentElement), v = (k) => cs.getPropertyValue(k).trim();
    await document.fonts?.ready;
    const W = 1080, H = 1350, c = Object.assign(document.createElement('canvas'), { width: W, height: H }), g = c.getContext('2d');
    g.fillStyle = v('--tema-aksen'); g.fillRect(0, 0, W, H);
    g.fillStyle = v('--tema-bg'); g.globalAlpha = 0.12; g.fillRect(60, 60, W - 120, H - 120); g.globalAlpha = 1;
    g.fillStyle = v('--tema-bg'); g.textAlign = 'center';
    g.font = `500 34px ${v('--tema-huruf-teks')}`; g.fillText('PESAN SUARA UNTUK', W / 2, 250);
    g.font = `400 92px ${v('--tema-huruf-judul')}`; g.fillText((info.names || []).join(' & ') || 'Pengantin', W / 2, 370, W - 160);
    const p = await peaks(56), bw = (W - 240) / p.length;
    p.forEach((l, i) => { const h = Math.max(14, l * 360); g.beginPath(); (g.roundRect ? g.roundRect(120 + i * bw + bw * 0.2, 700 - h / 2, bw * 0.6, h, bw * 0.3) : g.rect(120 + i * bw + bw * 0.2, 700 - h / 2, bw * 0.6, h)); g.fill(); });
    g.font = `600 44px ${v('--tema-huruf-teks')}`; g.fillText(guestName ? `dari ${guestName}` : 'dari seorang tamu', W / 2, 1000, W - 160);
    g.font = `400 34px ${v('--tema-huruf-teks')}`;
    g.fillText(`${fmt(durSec)} · ${recAt ? new Date(recAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}`, W / 2, 1060);
    if (!$('.maker').hidden) { g.globalAlpha = 0.7; g.font = `400 28px ${v('--tema-huruf-teks')}`; g.fillText('dibuat oleh dua kenari', W / 2, H - 110); g.globalAlpha = 1; }
    const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
    const file = new File([blob], 'kartu-pesan-suara.png', { type: 'image/png' });
    try {
      if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Pesan suara' }); $('#card-msg').textContent = ''; return; }
    } catch (e) { if (e.name === 'AbortError') { $('#card-msg').textContent = ''; return; } }
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
    a.click(); $('#card-msg').textContent = 'Kartu tersimpan di unduhan.';
  };

  $('#again').onclick = $('#retry').onclick = load;
  load();
})();
