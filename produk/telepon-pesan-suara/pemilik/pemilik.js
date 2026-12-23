// Halaman pemilik Telepon Pesan Suara: dengarkan, sembunyikan/tampilkan, hapus, unduh semua (ZIP), ekspor CSV,
// buat link kotak suara pengantin, dan jejak aktivitas. Masuk pakai link email (sesi 'dk-owner' sama dengan halaman pemilik lain).
// Akses tabel lewat Row Level Security: pemilik hanya melihat acara miliknya. File diputar lewat r2-sign + kunci dengar acara.
(() => {
  const $ = (s) => document.querySelector(s);
  const C = window.UNDANGAN_CONFIG || {};
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  const when = (t) => new Date(t).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  let tok = null, events = [], ev, msgs = [];

  async function api(path, opt = {}) {
    const r = await fetch(`${C.SUPABASE_URL}${path}`, { ...opt, headers: { ...(path.startsWith('/rest/v1/') ? C.SKEMA : null), apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    if (r.status === 401) { try { sessionStorage.removeItem('dk-owner'); } catch {} location.reload(); throw new Error('401'); }
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).message || `HTTP ${r.status}`);
    return r.status === 204 ? null : r.json();
  }
  const keyOf = (slug) => { try { return localStorage.getItem(`telepon-kunci:${slug}`); } catch { return null; } };
  const linkOf = (slug, k) => new URL(`../pengantin/?e=${encodeURIComponent(slug)}&k=${k}`, location.href).href;

  async function signed(files) {
    const k = keyOf(ev.slug), urls = {};
    if (!k) throw new Error('Buat link pengantin dulu: kunci itu juga dipakai untuk memutar dari halaman ini.');
    for (let i = 0; i < files.length; i += 200) {
      const r = await fetch(`${C.SUPABASE_URL}/functions/v1/r2-sign`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.SUPABASE_ANON_KEY },
        body: JSON.stringify({ mode: 'get', slug: ev.slug, key: k, product: 'telepon-pesan-suara', files: files.slice(i, i + 200) }),
      }).catch(() => null);
      if (!r?.ok) throw new Error(r?.status === 403 ? 'Kunci di perangkat ini sudah tidak berlaku. Buat link baru.' : 'Server unggah (r2-sign) belum bisa dihubungi.');
      Object.assign(urls, (await r.json()).urls);
    }
    return urls;
  }

  async function start() {
    if (!C.SUPABASE_URL) { $('#state').textContent = 'Supabase belum disambungkan (undangan-digital/config.js kosong).'; return; }
    const h = new URLSearchParams(location.hash.slice(1));
    if (h.get('access_token')) { try { sessionStorage.setItem('dk-owner', h.get('access_token')); } catch {} history.replaceState(null, '', location.pathname + location.search); }
    try { tok = sessionStorage.getItem('dk-owner'); } catch {}
    if (!tok) { $('#state').hidden = true; $('#login').hidden = false; return; }
    events = await api('/rest/v1/events?select=id,slug,config,status&order=created_at.desc');
    $('#logout').hidden = false;
    if (!events.length) { $('#state').textContent = 'Belum ada acara di akun ini.'; return; }
    $('#event').replaceChildren(...events.map((e) => new Option(`${(e.config?.names || []).join(' & ') || e.slug} · ${e.slug}`, e.id)));
    const want = new URLSearchParams(location.search).get('e');
    const pick = events.find((e) => e.slug === want) || events[0];
    $('#event').value = pick.id;
    $('#state').hidden = true; $('#app').hidden = false;
    await loadEvent();
  }

  async function loadEvent() {
    ev = events.find((e) => e.id === $('#event').value);
    const k = keyOf(ev.slug);
    $('#link').value = k ? linkOf(ev.slug, k) : '';
    msgs = await api(`/rest/v1/audio_messages?event_id=eq.${ev.id}&select=id,guest_name,duration,mime,status,recorded_at,r2_key,photo_r2_key,phone,untuk,sumber,delete_requested_at&order=recorded_at.asc`);
    const ready = msgs.filter((m) => m.status === 'ready');
    $('#summary').textContent = `${msgs.length} pesan · ${ready.length} tampil · total ${fmt(ready.reduce((s, m) => s + Number(m.duration), 0))}`;
    $('#empty').hidden = msgs.length > 0;
    $('#rows').replaceChildren(...msgs.map((m) => {
      const tr = document.createElement('tr'); tr.className = m.status === 'hidden' ? 'hidden' : '';
      const td = (t) => Object.assign(document.createElement('td'), { textContent: t });
      const st = m.status === 'pending' ? 'belum terunggah' : m.status === 'hidden' ? (m.delete_requested_at ? 'dihapus' : 'disembunyikan') : 'tampil';
      const who = `${m.guest_name || 'Tanpa nama'}${m.untuk === 'orangtua' ? ' (untuk orang tua)' : ''}${m.sumber === 'jauh' ? ' · dari jauh' : ''}${m.phone ? ` · ${m.phone}` : ''}`;
      const act = document.createElement('td');
      const b = (label, cls, fn) => { const x = Object.assign(document.createElement('button'), { className: `btn sm ${cls}`, textContent: label }); x.onclick = fn; act.append(x); };
      if (m.status === 'ready') b('▶', 'ghost', () => play(m));
      if (m.status === 'ready') b('Sembunyikan', 'ghost', () => setStatus(m, 'hidden'));
      if (m.status === 'hidden' && m.r2_key && !m.delete_requested_at) b('Tampilkan', 'ghost', () => setStatus(m, 'ready'));
      if (!m.delete_requested_at) b('Hapus', 'danger', () => remove(m));
      const stc = td(''); stc.append(Object.assign(document.createElement('span'), { className: 'tag', textContent: st }));
      const whoTd = td(who);
      if (m.photo_r2_key && m.status === 'ready') whoTd.prepend(Object.assign(document.createElement('img'), { className: 'foto', alt: `Foto ${m.guest_name || 'penelepon'}`, dataset: { key: m.photo_r2_key } }));
      tr.append(td(when(m.recorded_at)), whoTd, td(fmt(m.duration)), stc, act);
      return tr;
    }));
    // Foto penelepon (tambahan 'foto-penelepon'): satu tanda tangan untuk semua foto. Belum ada kunci = foto tidak tampil.
    const imgs = [...document.querySelectorAll('#rows img.foto')];
    if (imgs.length) signed(imgs.map((i) => i.dataset.key)).then((u) => imgs.forEach((i) => (i.src = u[i.dataset.key]))).catch(() => imgs.forEach((i) => i.remove()));
    const log = await api(`/rest/v1/audio_log?event_id=eq.${ev.id}&select=action,message_id,actor,at&order=at.desc&limit=200`).catch(() => []);
    const names = Object.fromEntries(msgs.map((m) => [m.id, m.guest_name || 'tanpa nama']));
    const label = { dibuat: 'dibuat di tablet', dikirim: 'terkirim', didengar_tamu: 'didengar tamu', kotak_dibuka: 'kotak suara dibuka pengantin', disembunyikan: 'disembunyikan', ditampilkan: 'ditampilkan lagi', dihapus_tamu: 'dihapus oleh tamu', dihapus_pemilik: 'dihapus pemilik' };
    $('#log').replaceChildren(...log.map((l) => Object.assign(document.createElement('li'), {
      textContent: `${when(l.at)} · ${label[l.action] || l.action}${l.message_id ? ` · ${names[l.message_id] || 'pesan terhapus'}` : ''}${l.actor ? ' · oleh pemilik' : ''}`,
    })));
  }

  async function play(m) {
    try { const u = await signed([m.r2_key]); const vid = /^video\//.test(m.mime || ''), p = $(vid ? '#player-video' : '#player'), q = $(vid ? '#player' : '#player-video'); q.pause(); q.hidden = true; p.hidden = false; p.src = u[m.r2_key]; p.play().catch(() => {}); }
    catch (e) { alert(e.message); }
  }
  async function setStatus(m, status) {
    await api(`/rest/v1/audio_messages?id=eq.${m.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }).catch((e) => alert(e.message));
    loadEvent();
  }
  async function remove(m) {
    if (!confirm(`Hapus pesan ${m.guest_name || 'tanpa nama'}? Pesan langsung hilang dari kotak suara pengantin. File suara dan fotonya dibersihkan dari cloud saat serah terima.`)) return;
    // Tanda hapus saja: browser tidak bisa menghapus file R2. Baris + file dibersihkan skrip Serah Terima.
    await api(`/rest/v1/audio_messages?id=eq.${m.id}`, { method: 'PATCH', body: JSON.stringify({ status: 'hidden', delete_requested_at: new Date().toISOString() }) }).catch((e) => alert(e.message));
    loadEvent();
  }

  const csvRows = () => [['waktu', 'tamu', 'untuk', 'sumber', 'telepon', 'durasi_detik', 'status', 'file', 'foto'],
    ...msgs.map((m) => [m.recorded_at, m.guest_name || '', m.untuk, m.sumber || 'telepon', m.phone || '', m.duration, m.status, m.r2_key || '', m.photo_r2_key || ''])]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const save = (blob, name) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name }); a.click(); };

  $('#csv').onclick = () => save(new Blob(['﻿' + csvRows()], { type: 'text/csv' }), `pesan-suara-${ev.slug}.csv`);
  $('#zip').onclick = async () => {
    const ready = msgs.filter((m) => m.status === 'ready');
    if (!ready.length) return ($('#zip-msg').textContent = 'Belum ada pesan yang tampil.');
    try {
      $('#zip-msg').textContent = 'Menyiapkan…';
      const urls = await signed(ready.flatMap((m) => [m.r2_key, m.photo_r2_key].filter(Boolean))), files = [];
      for (const [i, m] of ready.entries()) {
        $('#zip-msg').textContent = `Mengunduh ${i + 1}/${ready.length}…`;
        const data = new Uint8Array(await (await fetch(urls[m.r2_key])).arrayBuffer());
        const safe = (m.guest_name || 'tamu').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'tamu';
        files.push({ name: `${String(i + 1).padStart(3, '0')} ${safe}.${m.r2_key.split('.').pop()}`, data });
        if (m.photo_r2_key) files.push({ name: `${String(i + 1).padStart(3, '0')} ${safe}.jpg`, data: new Uint8Array(await (await fetch(urls[m.photo_r2_key])).arrayBuffer()) });
      }
      files.push({ name: 'daftar.csv', data: new TextEncoder().encode('﻿' + csvRows()) });
      save(window.DK_ZIP(files), `pesan-suara-${ev.slug}.zip`);
      $('#zip-msg').textContent = `Selesai: ${ready.length} pesan.`;
    } catch (e) { $('#zip-msg').textContent = e.message; }
  };
  $('#newkey').onclick = async () => {
    if (keyOf(ev.slug) && !confirm('Buat link baru? Link lama yang sudah dikirim ke pengantin tidak bisa dipakai lagi.')) return;
    try {
      const k = await api('/rest/v1/rpc/audio_new_listen_key', { method: 'POST', body: JSON.stringify({ p_slug: ev.slug }) });
      try { localStorage.setItem(`telepon-kunci:${ev.slug}`, k); } catch {}
      $('#link').value = linkOf(ev.slug, k);
    } catch (e) { alert(e.message); }
  };
  $('#copy').onclick = () => { if ($('#link').value) navigator.clipboard?.writeText($('#link').value).then(() => ($('#copy').textContent = 'Tersalin')); };
  $('#event').onchange = loadEvent;
  $('#logout').onclick = () => { try { sessionStorage.removeItem('dk-owner'); } catch {} location.reload(); };
  $('#login').onsubmit = async (e) => {
    e.preventDefault();
    // REST GoTrue membaca alamat kembali dari query redirect_to (options.emailRedirectTo hanya untuk supabase-js).
    const r = await fetch(`${C.SUPABASE_URL}/auth/v1/otp?redirect_to=${encodeURIComponent(location.href.split('#')[0])}`, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: $('#email').value, create_user: false }) }).catch(() => null);
    $('#login-msg').textContent = r?.ok ? 'Cek email Anda, lalu klik link masuknya.' : 'Gagal mengirim. Pastikan email ini akun pemilik.';
  };
  start().catch(() => { $('#state').hidden = false; $('#state').textContent = navigator.onLine ? 'Gagal memuat. Coba muat ulang.' : 'Tidak ada internet.'; });
})();
