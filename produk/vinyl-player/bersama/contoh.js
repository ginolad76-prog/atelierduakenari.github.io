// Mode CONTOH (?contoh=1): data contoh berlabel, tanpa Supabase, supaya halaman bisa dicoba dan dipotret.
// Keadaan ruang disimpan di localStorage sehingga tab pemutar dan tab remote di browser yang sama saling mengikuti.
// Lagu contoh: satu klip buatan sendiri (ffmpeg), bebas hak cipta, dipakai untuk semua judul.
const LAGU_URL = new URL('../contoh/lagu-contoh.mp3', import.meta.url).href;
const KODE = 'contoh01';
const LAGU = [
  ['t1', 'Langkah Pertama', 'Masuk pengantin'], ['t2', 'Sore di Mahakam', null], ['t3', 'Tarian Kenari', 'Dansa pertama'], ['t4', 'Pulang Bersama', 'Penutup'],
].map(([id, title, moment], i) => ({ id, title, artist: 'Dua Kenari (CONTOH)', duration_ms: 20000, moment, r2_key: `contoh/${id}.mp3`, cover_key: null,
  rights_class: 'original_artist_owned', guest_visible: true, position: i + 1, bytes: 160000, hidden: false, sebelum: null }));
const tampil = () => LAGU.filter((t) => !t.hidden);
const EVENT = {
  slug: 'contoh', title: 'Siti Rahmah & Ahmad Fauzi', names: ['Siti Rahmah', 'Ahmad Fauzi'], is_sample: true, kredit: true,
  theme: { bg: '#F6F1E7', fg: '#21312A', accent: '#1F5E4A', card: '#ECE4D3', font_display: 'Prata', font_body: 'Jost', motif: 'banjar' },
  vinyl: { pesan_sambut: 'Terima kasih sudah datang. Lagu ini kami pilih untuk menyambut kalian.', pesan_tutup: 'Terima kasih telah merayakan bersama kami.', gaya: 'acara', crossfade_ms: 3000, lagu_tema: 't1' },
};
const KUNCI = 'vinyl-contoh-ruang';
const baca = () => { try { return JSON.parse(localStorage.getItem(KUNCI)) || null; } catch { return null; } };
const simpan = (s) => { try { localStorage.setItem(KUNCI, JSON.stringify(s)); } catch {} };
const ruang = () => baca() || { version: 0, status: 'stopped', track_id: null, started_at: null, offset_ms: 0, volume: 80, locked: false, acked_version: 0, updated_by: '' };
const pos = (s) => (s.status === 'playing' ? s.offset_ms + (Date.now() - s.started_at) : s.offset_ms);
const lagu = (t) => ({ id: t.id, title: t.title, artist: t.artist, duration_ms: t.duration_ms, moment: t.moment, r2_key: t.r2_key, cover_key: null });
const paket = (s) => ({ state: { ...s, position_ms: pos(s) }, track: s.track_id ? lagu(LAGU.find((t) => t.id === s.track_id)) : null,
  host_online: true, server_now: Date.now(), phase: 'live', event: EVENT, playlist: tampil().map(lagu) });
const salah = (m) => { const e = new Error(m); e.status = 400; throw e; };
const tunda = (ms = 350) => new Promise((r) => setTimeout(r, ms)); // terasa seperti jaringan, supaya spinner terlihat

export async function rpc(fn, a = {}) {
  await tunda(fn === 'vinyl_state' ? 60 : 350);
  const s = ruang();
  switch (fn) {
    case 'vinyl_public': return a.p_key ? { phase: 'live', now_playing: s.status === 'playing' ? lagu(LAGU.find((t) => t.id === s.track_id)) : null, event: EVENT, tracks: EVENT.vinyl.tamu_tutup ? [] : tampil().map(lagu) } : null;
    case 'vinyl_device_ok': return a.p_code === KODE;
    case 'vinyl_state': if (a.p_code !== KODE) salah('Kode perangkat salah'); return paket(s);
    case 'vinyl_lock': s.locked = !!a.p_locked; s.version++; simpan(s); return null;
    case 'vinyl_listen_key_new': return 'contoh1234';
    case 'device_new': return KODE;
    case 'vinyl_track_exists': return null;
    case 'vinyl_host': if (a.p_type === 'ack') { s.acked_version = Math.max(s.acked_version, a.p_version); simpan(s); } else if (a.p_type === 'ended' && a.p_track_id === s.track_id) return rpc('vinyl_command', { p_cmd: 'NEXT', p_expected: s.version, p_label: 'pemutar' }); return paket(s);
    case 'vinyl_command': {
      const c = a.p_cmd, i = LAGU.findIndex((t) => t.id === s.track_id), main = s.status === 'playing', now = Date.now();
      if (s.locked && c !== 'VOLUME' && a.p_label !== 'pemutar') salah('Kontrol sedang dikunci oleh penyelenggara');
      if (['PLAY', 'NEXT', 'PREV', 'SEEK'].includes(c) && a.p_expected != null && a.p_expected !== s.version) salah(`Barusan diubah oleh ${s.updated_by || 'perangkat lain'}`);
      if (c === 'PLAY') { if (a.p_payload?.track_id) Object.assign(s, { track_id: a.p_payload.track_id, offset_ms: 0 }); else if (main) return paket(s); else if (i < 0) s.track_id = LAGU[0].id; Object.assign(s, { status: 'playing', started_at: now }); }
      if (c === 'PAUSE') { if (!main) return paket(s); Object.assign(s, { status: 'paused', offset_ms: pos(s), started_at: null }); }
      if (c === 'NEXT' || c === 'PREV') { const j = (i + (c === 'NEXT' ? 1 : -1) + LAGU.length) % LAGU.length; Object.assign(s, { track_id: LAGU[j].id, offset_ms: 0, started_at: main ? now : null }); }
      if (c === 'SEEK') Object.assign(s, { offset_ms: Math.max(0, Number(a.p_payload?.ms) || 0), started_at: main ? now : null });
      if (c === 'VOLUME') s.volume = Number(a.p_payload?.volume);
      s.version++; s.acked_version = s.version; s.updated_by = a.p_label || 'Remote'; simpan(s); return paket(s); // pemutar contoh langsung mengikuti
    }
  }
  salah(`Mode contoh: ${fn} tidak tersedia`);
}
export const kode = KODE;
export async function r2(body) {
  await tunda();
  if (body.mode === 'get') return { urls: Object.fromEntries(body.files.map((f) => [f, LAGU_URL])) };
  salah('Mode contoh: unggah dimatikan. Coba di acara sungguhan.');
}
export async function rest(path, { method = 'GET', body } = {}) {
  await tunda(method === 'GET' ? 80 : 350);
  const s = ruang();
  if (path.startsWith('events')) { if (method === 'PATCH') { EVENT.vinyl = body.config.vinyl; return null; } return [{ id: 'e1', status: 'live', config: { names: EVENT.names, paket: { 'vinyl-player': {} }, vinyl: EVENT.vinyl } }]; }
  if (path.startsWith('vinyl_room_state')) return [{ status: s.status, track_id: s.track_id, locked: s.locked, host_seen_at: new Date().toISOString() }];
  if (path.startsWith('vinyl_tracks')) {
    if (method === 'PATCH') { const id = /id=eq\.([^&]+)/.exec(path)?.[1]; Object.assign(LAGU.find((t) => t.id === id) || {}, body); LAGU.sort((a, b) => a.position - b.position); return null; }
    return LAGU.map((t) => ({ ...t }));
  }
  return [];
}
