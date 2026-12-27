// Halaman "Kenangan saya": tamu/?e=<slug>. Membaca ingatan tamu di HP ini (bersama/tamu.js) dan menampilkan
// pintu yang tersedia sesuai paket acara. Tidak menulis ke server; data tamu tetap milik produk masing-masing.
(async () => {
  const $ = (s) => document.querySelector(s);
  const q = new URLSearchParams(location.search);
  const slug = (q.get('e') || '').toLowerCase();
  const CFG = window.UNDANGAN_CONFIG || {};
  const LIVE = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY) && q.get('uji') !== '1';
  let putus = false;
  const gagal = () => { $('#muat').hidden = true; $('#gagal').hidden = false; window.DK_GAGAL($('#gagal'), putus
    ? { judul: 'Kenangannya belum terbuka', ket: 'Kenangan kalian tetap aman. Periksa internet, lalu coba lagi.', ulang: true, taman: true }
    : { judul: 'Acaranya tidak ditemukan', ket: 'Pindai lagi QR di meja, di layar TV, atau di hasil foto booth.', taman: true }); };
  if (!/^[a-z0-9-]{3,60}$/.test(slug)) return gagal();

  let ev = null;
  if (LIVE) {
    ev = await fetch(`${CFG.SUPABASE_URL.replace(/\/+$/, '')}/rest/v1/rpc/get_event`, { method: 'POST',
      headers: { ...CFG.SKEMA, apikey: CFG.SUPABASE_ANON_KEY, Authorization: `Bearer ${CFG.SUPABASE_ANON_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_slug: slug, p_code: null }) }).then((r) => { putus = r.status >= 500; return r.ok ? r.json() : null; }).catch(() => { putus = true; return null; });
  }
  if (!ev) ev = await fetch(`../undangan-digital/events/${slug}.json`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (!ev) return gagal();
  window.DK_TEMA?.terapkan({ motif: ev.style, ...(ev.theme || {}) });

  const T = window.DK_TAMU.catat(slug, {}); // juga menandai kunjungan
  const ada = (p) => ev.is_sample || !!ev.paket?.[p];
  const url = (path, p) => `../${path}?${new URLSearchParams({ e: slug, ...p })}`;
  const nama = (ev.names || []).join(' & ') || ev.label || 'Acara';
  $('#nama-acara').textContent = nama;
  document.title = `Kenangan saya · ${nama}`;
  if (ev.date) $('#tanggal').textContent = new Date(ev.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ev.timezone || undefined });
  $('#contoh').hidden = !ev.is_sample;
  if (T.nama) { $('#halo').textContent = `Halo, ${T.nama}.`; $('#halo').hidden = false; }

  // Kamera acara (QR Digicam): kode kamera tercatat saat tamu pernah memindai QR meja/TV di HP ini.
  if (ada('qr-digicam')) {
    $('#k-kamera').hidden = false;
    if (T.dc) {
      $('#kamera-ket').textContent = T.foto ? `${T.foto} foto di rol film kalian. Foto juga tampil di layar TV acara.` : 'Kamera acara sudah siap di HP ini.';
      $('#kamera-buka').href = url('qr-digicam/', { k: T.dc }); $('#kamera-buka').hidden = false;
    } else $('#kamera-ket').textContent = 'Pindai QR di meja atau di layar TV untuk memotret. Foto kalian bisa muncul di TV.';
  }
  // Pesan suara (Telepon): token dengar ulang tercatat saat tamu memindai QR setelah merekam.
  if (ada('telepon-pesan-suara')) {
    $('#k-suara').hidden = false;
    const s = T.suara || [];
    $('#suara-ket').textContent = s.length ? 'Dengarkan lagi pesan yang kalian rekam.' : 'Rekam pesan di telepon acara, lalu pindai QR dengar ulang yang muncul.';
    s.forEach((t, i) => {
      const li = document.createElement('li'), a = document.createElement('a');
      a.className = 'tombol dua'; a.href = url('telepon-pesan-suara/dengar/', { t }); a.textContent = s.length > 1 ? `Dengar pesan ${i + 1}` : 'Dengar pesan saya';
      li.append(a); $('#suara-list').append(li);
    });
  }
  // Photobooth: hasil booth tercatat oleh halaman hasil booth (tahap berikut, chat iPadBooth).
  if (ada('ipadbooth-acara')) {
    $('#k-booth').hidden = false;
    $('#booth-ket').textContent = 'Foto booth kalian tetap masuk album pengantin dan tampil di TV. QR kecil di hasil cetak bisa dipakai untuk unduh di rumah.';
  }
  // Ucapan (Buku Tamu).
  if (ada('buku-tamu-digital')) {
    $('#k-ucapan').hidden = false;
    $('#ucapan-ket').textContent = T.ucapan ? 'Terima kasih, ucapan kalian sudah terkirim.' : 'Tuliskan doa dan pesan singkat untuk pengantin.';
    $('#ucapan-buka').href = url('buku-tamu-digital/tulis/', T.u ? { u: T.u } : {});
    $('#ucapan-buka').hidden = !!T.ucapan;
  }

  $('#catatan').hidden = false;
  if (ev.kredit !== false) { $('#ajak').hidden = false; $('#brand').hidden = false; }
  $('#muat').hidden = true; $('#isi').hidden = $('#taman').hidden = false;
})();
