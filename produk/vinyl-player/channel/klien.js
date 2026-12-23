// Channel Koi: panggilan ke mesin channel (schema public milik Koi, TANPA header kenari) + mesin pendengar yang ikut detik server.
// ?contoh=1 = data contoh di browser ini saja (localStorage), tanpa Supabase, untuk pratinjau sebelum r2-sign mode channel dideploy.
import { Pemutar } from '../bersama/audio.js';

const C = window.UNDANGAN_CONFIG || {};
export const qs = new URLSearchParams(location.search);
export const contoh = qs.get('contoh') === '1';

export class GalatChannel extends Error { constructor(pesan, status = 0) { super(pesan); this.status = status; } }
const PESAN = { DITOLAK: 'Ditolak. Pastikan kamu masuk dengan akun pemilik Koi.', BAD_FILES: 'Alamat file tidak dikenal.', BAD_SIZE: 'File lebih dari 30 MB.', BAD_TYPE: 'Hanya MP3 atau M4A.' };

async function kirim(url, body, token) {
  let r;
  try { r = await fetch(url, { method: 'POST', headers: { apikey: C.SUPABASE_ANON_KEY, Authorization: `Bearer ${token || C.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch { throw new GalatChannel('Tidak ada koneksi. Periksa internet lalu coba lagi.'); }
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new GalatChannel(PESAN[j?.error] || j?.message || j?.error || `Galat ${r.status}`, r.status);
  return j;
}
export const rpc = (fn, args = {}, token) => contoh ? Contoh.rpc(fn, args) : kirim(`${C.SUPABASE_URL}/rest/v1/rpc/${fn}`, args, token);
export const r2 = (body, token) => contoh ? Contoh.r2(body) : kirim(`${C.SUPABASE_URL}/functions/v1/r2-sign`, { mode: 'channel', ...body }, token);

// Link putar bertanda tangan (1 jam), disimpan 50 menit.
const cache = new Map();
export async function urlFile(station, files) {
  const perlu = [...new Set(files.filter(Boolean))].filter((f) => !(cache.get(f)?.exp > Date.now()));
  if (perlu.length) { const { urls } = await r2({ op: 'putar', station, files: perlu }); for (const [f, u] of Object.entries(urls)) cache.set(f, { u, exp: Date.now() + 50 * 60e3 }); }
  return Object.fromEntries(files.filter(Boolean).map((f) => [f, cache.get(f)?.u]));
}
export const hematData = () => !!(navigator.connection?.saveData || /(^|-)2g|3g/.test(navigator.connection?.effectiveType || '') || (navigator.deviceMemory && navigator.deviceMemory <= 2));

// ---------- Mesin pendengar ----------
// Posisi = posisi server + waktu sejak jawaban diterima. Selisih > 1,5 detik → lompat; selisih kecil dibiarkan (lompatan kecil terdengar patah).
export class Pendengar {
  constructor({ station, onInfo, onStatus }) {
    this.station = station; this.onInfo = onInfo; this.onStatus = onStatus;
    this.pemutar = new Pemutar('saku'); this.dengar = false; this.gagal = 0; this.s = null; this.tTerima = 0; this.timer = 0;
    this.hemat = hematData();
    try { this.sesi = sessionStorage.getItem('channel-sesi') || crypto.randomUUID(); sessionStorage.setItem('channel-sesi', this.sesi); } catch { this.sesi = crypto.randomUUID(); }
    this.pemutar.onended = () => this.cek(); // lagu habis: langsung tanya lagu berikutnya
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.cek(); });
  }
  posisi() { const s = this.s; if (!s?.track) return 0; return s.status === 'paused' ? s.position_ms : s.position_ms + (Date.now() - this.tTerima); }
  // Harus dipanggil dari ketukan (aturan browser soal bunyi).
  async mulai() { this.dengar = true; try { this.pemutar.el.play().catch(() => {}); } catch {} await this.cek(); }
  berhenti() { this.dengar = false; this.pemutar.jeda(); this.pemutar.kunci = null; this.onStatus?.('diam'); }
  async cek() {
    clearTimeout(this.timer);
    let s;
    try { s = await rpc('channel_now', { p_station: this.station, p_hemat: this.hemat, p_sesi: this.dengar ? this.sesi : null }); this.gagal = 0; }
    catch { this.gagal++; if (this.gagal >= 3) this.onStatus?.('sinyal'); this.timer = setTimeout(() => this.cek(), 15000); return; }
    this.s = s; this.tTerima = Date.now(); this.onInfo?.(s);
    if (!s) { this.pemutar.jeda(); this.pemutar.kunci = null; this.onStatus?.('kosong'); this.jadwal(60000); return; }
    if (this.dengar) await this.ikut().catch(() => { this.gagal++; this.onStatus?.(this.gagal >= 3 ? 'sinyal' : 'memuat'); });
    const sisa = s.track.duration_ms - this.posisi();
    this.jadwal(s.status === 'playing' ? Math.min(this.dengar ? 15000 : s.next_check_ms || 30000, Math.max(1000, sisa + 400)) : 15000);
  }
  jadwal(ms) { clearTimeout(this.timer); if (!this.dengar && document.visibilityState === 'hidden') return; this.timer = setTimeout(() => this.cek(), ms); }
  async ikut() {
    const s = this.s, t = s.track, p = this.pemutar;
    if (s.status === 'paused') { p.jeda(); this.onStatus?.('jeda'); return; }
    if (p.kunci !== t.id) {
      this.onStatus?.('memuat');
      const key = (this.hemat && t.r2_key_hemat) || t.r2_key;
      const { [key]: url } = await urlFile(this.station, [key]);
      if (!url) throw new Error('link');
      await p.putar({ kunci: t.id, url, offsetMs: this.posisi() });
    } else {
      if (this.posisi() >= t.duration_ms - 300) return; // ujung lagu: tunggu jawaban lagu berikutnya, jangan putar ulang
      if (p.el.paused) await p.lanjut();
      if (Math.abs(p.posisiMs() - this.posisi()) > 1500) p.geser(this.posisi());
    }
    this.onStatus?.('dengar');
  }
}

// ---------- Contoh (pratinjau tanpa server) ----------
// Dua tab di browser yang sama (siaran + dengar) saling melihat lewat localStorage.
const LAGU_CONTOH = '../contoh/lagu-contoh.mp3';
const Contoh = {
  muat() {
    try { const d = JSON.parse(localStorage.getItem('channel-contoh-2')); if (d?.tracks) return d; } catch {}
    const t = (st, i, title, artist) => ({ id: `${st}-${i}`, station_id: st, title, artist, duration_ms: 20000 /* panjang lagu-contoh.mp3 */, r2_key: `channel/${st}/2026-12-23/0000000${i}-0000-0000-0000-000000000000.mp3`, r2_key_hemat: null, cover_key: null, hidden: false, position: i, rights_class: 'royalty_free_certified' });
    return { tracks: [t('koi', 1, 'Teh Tarik Sore', 'Dua Koi'), t('koi', 2, 'Karavan Malam', 'Dua Koi'), t('koi', 3, 'Hujan di Mahakam', 'Tepian'), t('koi', 4, 'Lampu Kota', 'Tepian'), t('koi', 5, 'Pelan-pelan Saja', 'Rumah Kayu'), t('koi', 6, 'Kopi Terakhir', 'Rumah Kayu'), t('kolam', 1, 'Teh Tarik Sore', 'Dua Koi')], state: {} };
  },
  simpan(d) { localStorage.setItem('channel-contoh-2', JSON.stringify(d)); },
  keadaan(d, st) {
    const now = Date.now(), list = d.tracks.filter((t) => t.station_id === st && !t.hidden).sort((a, b) => a.position - b.position);
    const s = d.state[st];
    const lagu = (t) => ({ id: t.id, title: t.title, artist: t.artist, duration_ms: t.duration_ms, r2_key: t.r2_key, r2_key_hemat: t.r2_key_hemat, cover_key: t.cover_key });
    const bungkus = (o) => ({ ...o, version: s?.version || 0, offset_ms: 0, server_now: new Date(now).toISOString(), server_now_ms: now, started_at: new Date(now - o.position_ms).toISOString(), next_check_ms: 30000, station: { id: st, judul: st === 'koi' ? 'Koi' : 'Kolam Koi' } });
    if (s?.mode === 'siaran') {
      const t = d.tracks.find((x) => x.id === s.track_id && !x.hidden);
      const pos = s.offset_ms + (s.status === 'playing' ? now - s.started_at : 0);
      if (t && (s.host_seen_at > now - 120e3 || (s.status === 'playing' && pos < t.duration_ms))) return bungkus({ mode: 'siaran', status: s.status, track: lagu(t), position_ms: Math.min(pos, t.duration_ms), next: null });
    }
    const total = list.reduce((a, t) => a + t.duration_ms, 0);
    if (!total) return null;
    let pos = now % total, i = 0;
    while (pos >= list[i].duration_ms) { pos -= list[i].duration_ms; i++; }
    const n = list[(i + 1) % list.length];
    return bungkus({ mode: 'bawaan', status: 'playing', track: lagu(list[i]), position_ms: pos, next: { title: n.title, artist: n.artist } });
  },
  async rpc(fn, a) {
    await new Promise((r) => setTimeout(r, 120));
    const d = this.muat();
    if (fn === 'channel_now') return this.keadaan(d, a.p_station);
    if (fn === 'channel_library') return { tracks: d.tracks.filter((t) => t.station_id === a.p_station).sort((x, y) => x.position - y.position), listeners: 2, stations: [{ id: 'koi', judul: 'Koi', aktif: true }, { id: 'kolam', judul: 'Kolam Koi', aktif: true }], now: this.keadaan(d, a.p_station) };
    if (fn === 'channel_track_add') { const t = { id: `${a.p_station}-${Date.now()}`, station_id: a.p_station, title: a.p_title, artist: a.p_artist || '', duration_ms: a.p_duration_ms, r2_key: a.p_r2_key, r2_key_hemat: null, cover_key: null, hidden: false, position: d.tracks.length + 1, rights_class: a.p_rights }; d.tracks.push(t); this.simpan(d); return t; }
    if (fn === 'channel_track_set') { const t = d.tracks.find((x) => x.id === a.p_id); if (a.p_hidden !== null) t.hidden = a.p_hidden; if (a.p_position !== null) t.position = a.p_position; if (a.p_title) t.title = a.p_title; if (a.p_artist !== null) t.artist = a.p_artist; this.simpan(d); return t; }
    if (fn === 'channel_command') {
      const now = Date.now();
      for (const st of a.p_stations) {
        const s = d.state[st] || (d.state[st] = { mode: 'bawaan', version: 0 });
        if (a.p_op === 'detak') { if (s.mode === 'siaran') s.host_seen_at = now; continue; }
        s.version++;
        if (a.p_op === 'putar') Object.assign(s, { mode: 'siaran', status: 'playing', track_id: a.p_track, started_at: now, offset_ms: a.p_offset_ms || 0, host_seen_at: now });
        if (a.p_op === 'jeda') Object.assign(s, { status: 'paused', offset_ms: a.p_offset_ms || 0, host_seen_at: now });
        if (a.p_op === 'lanjut') Object.assign(s, { status: 'playing', started_at: now, host_seen_at: now });
        if (a.p_op === 'selesai') Object.assign(s, { mode: 'bawaan', track_id: null });
      }
      this.simpan(d); return this.keadaan(d, a.p_stations[0]);
    }
    throw new GalatChannel('fungsi contoh tidak ada');
  },
  async r2(b) {
    if (b.op === 'putar') return { urls: Object.fromEntries(b.files.map((f) => [f, LAGU_CONTOH])) };
    if (b.op === 'unggah') return { key: `channel/${b.station}/2026-12-23/${crypto.randomUUID()}.${b.ext}`, url: null, headers: {} };
    throw new GalatChannel('contoh');
  },
};
