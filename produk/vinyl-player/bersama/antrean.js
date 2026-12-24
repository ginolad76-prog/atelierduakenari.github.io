// Antrean lagu seperti pemutar musik biasa (murni, diuji di uji-album.mjs). Dipakai Piringan Pribadi dan siaran Channel Koi.
// daftar = album/daftar yang sedang diputar; sisip = lagu yang sengaja diantrekan, selalu didahulukan.
export class Antrean {
  constructor({ acak = false, rng = Math.random } = {}) { this.acak = acak; this.rng = rng; this.daftar = []; this.urutan = []; this.sisip = []; this.riwayat = []; this.kini = null; this.pos = 0; }
  kocok(l) { const a = [...l]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  susun() {
    const ada = this.daftar.includes(this.kini), lain = this.daftar.filter((x) => x !== this.kini);
    this.urutan = this.acak ? [...(ada ? [this.kini] : []), ...this.kocok(lain)] : [...this.daftar];
    this.pos = ada ? this.urutan.indexOf(this.kini) : -1;
  }
  mulai(daftar, kini) { if (this.kini && this.kini !== kini) this.ingat(); this.daftar = [...new Set(daftar)]; this.kini = kini; this.susun(); }
  ingat() { this.riwayat.push(this.kini); this.riwayat.splice(0, this.riwayat.length - 50); }
  setAcak(on) { this.acak = on; this.susun(); }
  lanjut() {
    if (!this.sisip.length && !this.urutan.length) return this.kini;
    if (this.kini) this.ingat();
    if (this.sisip.length) return (this.kini = this.sisip.shift());
    if (this.pos + 1 >= this.urutan.length) { if (this.acak) this.susun(); this.pos = this.acak && this.urutan.length > 1 ? 1 : 0; } else this.pos++;
    return (this.kini = this.urutan[this.pos]);
  }
  mundur() {
    if (this.riwayat.length) { this.kini = this.riwayat.pop(); const i = this.urutan.indexOf(this.kini); if (i >= 0) this.pos = i; }
    else if (this.urutan.length) { this.pos = (this.pos - 1 + this.urutan.length) % this.urutan.length; this.kini = this.urutan[this.pos]; }
    return this.kini;
  }
  berikutnya(maks = 30) { // [{ id, sisip }] sesuai urutan yang benar-benar akan diputar
    const n = this.urutan.length, sisa = Array.from({ length: Math.max(0, n - (this.pos >= 0 ? 1 : 0)) }, (_, k) => this.urutan[(this.pos + 1 + k) % n]);
    return [...this.sisip.map((id) => ({ id, sisip: true })), ...sisa.map((id) => ({ id, sisip: false }))].slice(0, maks);
  }
  tambah(ids, depan = false) { this.sisip = depan ? [...ids, ...this.sisip] : [...this.sisip, ...ids]; }
  buang(ke) { // nomor di berikutnya()
    if (ke < this.sisip.length) { this.sisip.splice(ke, 1); return; }
    const id = this.berikutnya(Infinity)[ke]?.id; if (!id) return;
    const i = this.urutan.indexOf(id); this.urutan.splice(i, 1); this.daftar = this.daftar.filter((x) => x !== id); if (i <= this.pos) this.pos--;
  }
  lupakan(id) { const l = (a) => a.filter((x) => x !== id); this.sisip = l(this.sisip); this.riwayat = l(this.riwayat); this.daftar = l(this.daftar); const i = this.urutan.indexOf(id); if (i >= 0) { this.urutan.splice(i, 1); if (i <= this.pos) this.pos--; } }
}
