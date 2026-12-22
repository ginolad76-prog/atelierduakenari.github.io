// Channel Koi: layar dengar untuk HP dan TV karavan. ?st=koi|kolam, ?kios=1 untuk TV (layar tetap menyala, teks besar).
import { Pendengar, qs, contoh } from '../channel/klien.js';
import { Turntable } from '../bersama/vinyl.js';
import { sesiMedia } from '../bersama/audio.js';

const $ = (s) => document.querySelector(s);
const station = /^[a-z0-9-]{2,30}$/.test(qs.get('st') || '') ? qs.get('st') : 'koi';
const kios = qs.get('kios') === '1';
if (kios) document.documentElement.classList.add('kios');
const tt = new Turntable($('#tt'), { style: 'acara', onToggle: () => tombol() });
const ganti = (el, teks) => { if (el.textContent === teks) return; el.textContent = teks; el.classList.remove('masuk'); void el.offsetWidth; el.classList.add('masuk'); };

const STATUS = {
  memuat: 'Memuat lagu…', jeda: 'Siaran sedang dijeda sebentar.', kosong: '',
  sinyal: 'Sinyal lemah. Musiknya lanjut lagi begitu sinyal kembali.', dengar: '', diam: '',
};
const p = new Pendengar({
  station,
  onInfo(s) {
    $('#dengar').removeAttribute('aria-busy');
    $('#dengarkan').disabled = !s;
    if (!s) { ganti($('#judul'), 'Belum ada lagu di channel ini'); $('#artis').textContent = '\u00a0'; $('#berikut').textContent = ''; tt.setLabel({ title: 'Koi' }); return; }
    const t = s.track;
    $('#mode').textContent = s.mode === 'siaran' ? `${s.station.judul} · siaran langsung dari karavan` : `${s.station.judul} · lagu pilihan`;
    ganti($('#judul'), t.title); $('#artis').textContent = t.artist || '\u00a0';
    $('#berikut').textContent = s.next?.title ? `Berikutnya: ${s.next.title}${s.next.artist ? ` · ${s.next.artist}` : ''}` : '';
    tt.setLabel({ title: s.station.judul, sub: s.mode === 'siaran' ? 'Siaran' : '33⅓' });
    if (p.dengar) sesiMedia({ title: t.title, artist: t.artist, album: 'Channel Koi', onPlay: () => p.mulai(), onPause: () => matikan() });
  },
  onStatus(k) {
    $('#status').textContent = STATUS[k] ?? '';
    $('#coba').hidden = k !== 'sinyal';
    $('#dengarkan').disabled = k === 'kosong';
    tt.setPlaying(k === 'dengar'); if (k === 'dengar' && tt.armState === 'rest') tt.turunkan(); if (k === 'diam' || k === 'kosong') tt.angkat();
  },
});

async function tombol() { if (p.dengar) matikan(); else { getarkan(); await p.mulai(); tampilDengar(true); } }
function matikan() { p.berhenti(); tampilDengar(false); }
function tampilDengar(on) {
  $('#dengarkan').hidden = on; $('#bisu').hidden = !on; $('#catatan').hidden = on;
  $('#bisu').setAttribute('aria-pressed', 'false'); $('#bisu').textContent = 'Bisukan';
}
const getarkan = () => { try { navigator.vibrate?.(10); } catch {} };
$('#dengarkan').addEventListener('click', tombol);
$('#bisu').addEventListener('click', () => {
  const bisu = !p.pemutar.el.muted;
  for (const d of p.pemutar.dek) d.el.muted = bisu;
  $('#bisu').setAttribute('aria-pressed', String(bisu)); $('#bisu').textContent = bisu ? 'Bunyikan' : 'Bisukan';
});
$('#coba').addEventListener('click', () => p.cek());

// Garis waktu: transform saja (tanpa ubah ukuran), 4x per detik.
setInterval(() => { const t = p.s?.track; if (t) $('#garis').style.transform = `scaleX(${Math.min(1, p.posisi() / t.duration_ms)})`; }, 250);

if (kios) {
  $('#dengarkan').textContent = 'Nyalakan suara TV';
  const jaga = () => navigator.wakeLock?.request('screen').catch(() => {}); jaga(); document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && jaga());
  let tk; document.addEventListener('pointermove', () => { document.documentElement.classList.remove('diam-kursor'); clearTimeout(tk); tk = setTimeout(() => document.documentElement.classList.add('diam-kursor'), 3000); });
}
if (contoh) window.__channel = p; // pratinjau: untuk uji sinkron
p.cek();
