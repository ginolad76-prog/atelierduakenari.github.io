// Two audio paths (blueprint §15):
//  studio — two <audio> decks routed through Web Audio: equal-power crossfade, GainNode volume (iOS ignores element.volume), analyser.
//  saku   — one plain <audio>: keeps playing with the screen locked on iPhone, lock-screen controls via Media Session.
// The mode is fixed per session: once an element is routed into Web Audio it cannot be un-routed.
const tunggu = (el, ev, ms) => new Promise((ok, no) => {
  const t = setTimeout(() => { bersih(); no(new Error('timeout')); }, ms);
  const ya = () => { bersih(); ok(); }, tidak = () => { bersih(); no(el.error || new Error('error')); };
  const bersih = () => { clearTimeout(t); el.removeEventListener(ev, ya); el.removeEventListener('error', tidak); };
  el.addEventListener(ev, ya, { once: true }); el.addEventListener('error', tidak, { once: true });
});

function kurva(dari, ke, n = 64) { // equal-power
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = i / (n - 1); a[i] = dari > ke ? Math.cos((x * Math.PI) / 2) : Math.sin((x * Math.PI) / 2); }
  return a;
}

export class Pemutar {
  constructor(mode = 'studio') {
    this.mode = mode; this.kunci = null; this.vol = 0.8; this.onended = null; this.ontime = null;
    const buat = () => { const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.playsInline = true; return el; };
    this.dek = [{ el: buat() }, { el: buat() }]; this.aktif = 0;
    for (const d of this.dek) {
      d.el.addEventListener('ended', () => { if (d === this.dek[this.aktif]) this.onended?.(this.kunci); });
      d.el.addEventListener('timeupdate', () => { if (d === this.dek[this.aktif]) this.ontime?.(this.posisiMs()); });
    }
  }
  // Must run inside a user gesture (tap). Creates/resumes the AudioContext in studio mode.
  async buka() {
    if (this.mode !== 'studio') return;
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = this.vol;
      this.analyser = this.ctx.createAnalyser(); this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.82;
      this.master.connect(this.analyser).connect(this.ctx.destination);
      for (const d of this.dek) { d.src = this.ctx.createMediaElementSource(d.el); d.gain = this.ctx.createGain(); d.gain.gain.value = 0; d.src.connect(d.gain).connect(this.master); }
      this.ctx.addEventListener('statechange', () => this.onstate?.(this.ctx.state));
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }
  get el() { return this.dek[this.aktif].el; }
  get siap() { return this.mode === 'saku' || this.ctx?.state === 'running'; }
  posisiMs() { return Math.round((this.el.currentTime || 0) * 1000); }
  durasiMs() { const d = this.el.duration; return Number.isFinite(d) ? Math.round(d * 1000) : 0; }
  sedangMain() { return !this.el.paused && !this.el.ended; }

  // Load `url` for track `kunci` at offsetMs and play. Crossfades from the current deck when one is playing.
  async putar({ kunci, url, offsetMs = 0, crossfadeMs = 0, main = true }) {
    const lama = this.dek[this.aktif], adaLama = !lama.el.paused && this.kunci && this.kunci !== kunci;
    const baru = this.mode === 'studio' && adaLama ? this.dek[1 - this.aktif] : lama;
    if (baru !== lama) baru.el.pause();
    baru.el.src = url; baru.el.load();
    await tunggu(baru.el, 'loadedmetadata', 15000);
    baru.el.currentTime = Math.max(0, offsetMs / 1000);
    if (!main) { this.kunci = kunci; this.aktif = this.dek.indexOf(baru); if (baru.gain) baru.gain.gain.value = 1; return; }
    if (this.mode === 'studio') {
      const t = this.ctx.currentTime, cf = Math.max(0.05, (adaLama ? crossfadeMs : 60) / 1000);
      baru.gain.gain.cancelScheduledValues(t); baru.gain.gain.setValueAtTime(0, t);
      await baru.el.play();
      baru.gain.gain.setValueCurveAtTime(kurva(0, 1), this.ctx.currentTime, cf);
      if (baru !== lama) {
        lama.gain.gain.cancelScheduledValues(this.ctx.currentTime);
        lama.gain.gain.setValueCurveAtTime(kurva(1, 0), this.ctx.currentTime, cf);
        setTimeout(() => { if (this.dek[this.aktif] !== lama) lama.el.pause(); }, cf * 1000 + 80);
      }
    } else {
      baru.el.volume = this.vol; await baru.el.play();
    }
    this.kunci = kunci; this.aktif = this.dek.indexOf(baru); // berganti bersamaan: posisi lagu lama tidak boleh terbaca sebagai lagu baru
  }
  async lanjut() { if (this.mode === 'studio') { const g = this.dek[this.aktif].gain.gain; g.cancelScheduledValues(this.ctx.currentTime); g.setValueAtTime(1, this.ctx.currentTime); } await this.el.play(); }
  jeda() { for (const d of this.dek) d.el.pause(); }
  geser(ms) { this.el.currentTime = Math.max(0, ms / 1000); }
  setVolume(v) {
    this.vol = Math.min(1, Math.max(0, v));
    if (this.master) this.master.gain.setTargetAtTime(this.vol, this.ctx.currentTime, 0.05);
    else for (const d of this.dek) d.el.volume = this.vol;
  }
  // 0..1 loudness for the visualizer; null when no analyser (saku mode).
  level() {
    if (!this.analyser) return null;
    const a = this.buf || (this.buf = new Uint8Array(this.analyser.frequencyBinCount));
    this.analyser.getByteFrequencyData(a);
    let s = 0; for (let i = 2; i < 48; i++) s += a[i];
    return s / (46 * 255);
  }
}

export function sesiMedia({ title, artist, album, cover, onPlay, onPause, onNext, onPrev }) {
  if (!('mediaSession' in navigator)) return;
  navigator.mediaSession.metadata = new MediaMetadata({ title, artist, album, artwork: cover ? [{ src: cover, sizes: '600x600' }] : [] });
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f || null); } catch {} };
  set('play', onPlay); set('pause', onPause); set('nexttrack', onNext); set('previoustrack', onPrev);
}
