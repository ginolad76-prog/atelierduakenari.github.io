// Check-in di meja penerima tamu (tahap 4). Alamat: checkin/?e=<slug>&d=<kode perangkat>.
// Cari nama / ketik kode undangan / pindai QR undangan -> tamu tercatat -> avatar pixel-nya disambut di TV.
(async () => {
  const $ = (s) => document.querySelector(s);
  let ev, count = 0;

  if (!BT.device) {
    $('#loading').hidden = true; $('#login').hidden = false;
    try { await BT.event(); await BT.look(true); } catch {}
    $('#login').addEventListener('submit', (e) => {
      e.preventDefault();
      const d = $('#dev').value.replace(/[^a-z0-9]/gi, '');
      if (d) location.search = new URLSearchParams({ e: BT.slug, d }).toString();
    });
    return;
  }
  try { ev = await BT.event(); await BT.look(true); }
  catch (e) { return BT.gagal(e, 'Daftar tamunya tidak ditemukan', 'Periksa link tablet dari tim Dua Kenari.'); }
  if (!BT.paket().checkin) return BT.blocked('Belum termasuk paket', 'Paket acara ini belum termasuk check-in avatar pixel.');
  if (BT.mati('tamu')) return BT.blocked('Check-in sedang ditutup', 'Tamu belum bisa check-in di sini. Hubungi kru Dua Kenari.');
  document.title = `Check-in · ${BT.names()}`;
  $('#names').textContent = BT.names();
  $('#contoh').hidden = !ev.is_sample;
  $('#loading').hidden = true; $('#main').hidden = false;
  const fail = (m) => { $('#err').textContent = m; $('#err').hidden = !m; };
  const stat = () => { $('#stat').textContent = count ? `${count} tamu check-in dari tablet ini` : 'Belum ada tamu check-in dari tablet ini.'; };
  stat();

  // ---------- cari nama ----------
  let t;
  $('#q').addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(async () => {
      fail('');
      try {
        const r = await BT.checkin.search($('#q').value);
        $('#results').innerHTML = r.map((g) => `<li><button type="button" data-code="${BT.esc(g.code)}"><span>${BT.esc(g.name)}</span>${g.checked_in ? '<span class="tag">sudah check-in</span>' : ''}</button></li>`).join('')
          || ($('#q').value.trim().length >= 2 ? '<li class="muted">Nama tidak ditemukan. Coba sebagian nama saja, atau pakai kode di undangan.</li>' : '');
      } catch (e) { fail(/perangkat/.test(e.message) ? 'Kode perangkat salah. Hubungi kru Dua Kenari.' : 'Belum terhubung. Periksa sinyal.'); }
    }, 250);
  });
  $('#results').addEventListener('click', (e) => { const b = e.target.closest('button[data-code]'); if (b) go(b.dataset.code); });
  $('#code-form').addEventListener('submit', (e) => { e.preventDefault(); const c = $('#code').value.trim(); if (c) go(c); });

  // ---------- check-in + sambutan ----------
  async function go(code) {
    fail('');
    try {
      const r = await BT.checkin.go(code);
      if (r.first) count++;
      stat(); welcome(r);
    } catch (e) {
      fail(/tamu/.test(e.message) ? 'Kode tamu tidak ditemukan. Coba cari dengan nama.' : /perangkat/.test(e.message) ? 'Kode perangkat salah. Hubungi kru Dua Kenari.' : 'Check-in belum tersimpan. Periksa sinyal lalu coba lagi.');
    }
  }
  function welcome(r) {
    const [a] = BT_AVATAR.sprites(r.name), c = $('#avatar').getContext('2d');
    c.clearRect(0, 0, 10, 14); c.drawImage(a, 0, 0);
    $('#hello').textContent = `Selamat datang, ${r.name}!`;
    $('#hello-sub').textContent = r.first ? 'Avatar kalian sedang berjalan masuk ke layar TV.' : 'Tamu ini sudah check-in sebelumnya.';
    $('#main').hidden = true; $('#welcome').hidden = false; $('#welcome').focus();
    setTimeout(() => {
      $('#welcome').hidden = true; $('#main').hidden = false;
      $('#q').value = ''; $('#code').value = ''; $('#results').innerHTML = ''; $('#q').focus();
    }, 4000);
  }

  // ---------- pindai QR undangan (browser yang mendukung BarcodeDetector, mis. Chrome Android) ----------
  BT_PINDAI.alat((code) => { window.BT_RASA?.getar(15); window.BT_RASA?.ding(); go(code); }); // pemindai QR USB/Bluetooth
  if (BT_PINDAI.bisa) {   // BarcodeDetector, atau jsQR di iPad/iPhone (bersama/pindai.js)
    $('#scan-btn').hidden = false;
    let stream, timer;
    const stop = () => { clearInterval(timer); stream?.getTracks().forEach((x) => x.stop()); stream = null; $('#scan').hidden = true; $('#scan-btn').textContent = 'Pindai QR undangan'; };
    $('#scan-btn').onclick = async () => {
      if (stream) return stop();
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        $('#video').srcObject = stream; $('#scan').hidden = false; $('#scan-btn').textContent = 'Tutup kamera';
        const baca = await BT_PINDAI.detektor();
        timer = setInterval(async () => {
          const teks = await baca($('#video')).catch(() => null);
          if (!teks) return;
          // QR berisi link undangan (…?e=slug&u=kode) atau kode saja.
          const code = BT_PINDAI.kode(teks);
          window.BT_RASA?.getar(15); window.BT_RASA?.ding();   // QR terbaca: getar + ding seketika
          stop(); go(code);
        }, 400);
      } catch { stop(); fail('Kamera belum bisa dibuka. Cari dengan nama atau ketik kodenya.'); }
    };
  }
  BT.kiosk();   // layar penuh, tidak mati, keluar dengan kode perangkat
  $('#q').focus();
})();
