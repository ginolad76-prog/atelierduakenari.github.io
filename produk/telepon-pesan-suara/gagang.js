// Sakelar gagang telepon jadul: papan tombol USB mengirimnya sebagai tombol keyboard. Hanya logika, tanpa DOM (uji: tes/uji-gagang.mjs).
// mode 'tahan' = tombol ditekan selama gagang diangkat (terbalik: ditekan selama gagang di tempatnya); 'ketuk' = satu ketukan tiap angkat/tutup.
window.TPS_GAGANG = ({ mode = 'mati', tombol = 'Space', terbalik = false, angkat, tutup, kini = () => performance.now(), nanti = (f, ms) => setTimeout(f, ms), batal = (id) => clearTimeout(id) }) => {
  const GETAR = 80, JEDA_KETUK = 300, HILANG = 1000; // ms
  let ditekan = false, terangkat = false, timer, terakhir = -Infinity;
  const ubah = (v) => { if (v === terangkat) return; terangkat = v; (v ? angkat : tutup)(); };
  const tenang = () => { batal(timer); timer = nanti(() => ubah(ditekan !== terbalik), GETAR); }; // tunggu sakelar berhenti bergetar
  return {
    get terangkat() { return terangkat; },
    setel(v) { batal(timer); terangkat = v; ditekan = v !== terbalik; },
    turun({ code, repeat }) {
      if (mode === 'mati' || code !== tombol) return false;
      const jeda = kini() - terakhir;
      if (mode === 'ketuk') {
        if (!repeat && jeda >= JEDA_KETUK) { terakhir = kini(); ubah(!terangkat); }
        return true;
      }
      terakhir = kini();
      if (repeat && (ditekan || !terbalik)) return true;
      // Tekan baru padahal belum pernah dilepas: sinyal lepasnya hilang (layar sempat kehilangan fokus). Anggap sudah ditutup.
      if (ditekan && jeda > HILANG) ubah(terbalik);
      ditekan = true; tenang();
      return true;
    },
    naik({ code }) {
      if (mode === 'mati' || code !== tombol) return false;
      if (mode === 'tahan') { ditekan = false; tenang(); }
      return true;
    },
  };
};
