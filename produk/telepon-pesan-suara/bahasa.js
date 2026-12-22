// Dua bahasa per acara (FITUR-200 no. 19), pola sama dengan Buku Tamu:
// events.config.audio_guestbook.bahasa = "en" (Inggris saja) atau "id+en" (tamu memilih). ?lang=en untuk mencoba.
// Elemen [data-t] diterjemahkan dari teks Indonesianya; teks dinamis lewat TPS_T('...').
(() => {
  const EN = {
    'Telepon Pesan Suara': 'Voice Message Phone',
    'Angkat gagang telepon': 'Pick up the phone',
    'Sentuh untuk menelepon': 'Touch to make a call',
    'Angkat gagang': 'Pick up the handset',
    'Sentuh layar': 'Touch the screen',
    'Atau sentuh layar untuk mulai': 'Or touch the screen to start',
    'Mulai menelepon': 'Start the call',
    'Dengar sapaan pengantin': 'Hear the couple’s greeting',
    'Bicara setelah bunyi tuut': 'Speak after the beep',
    'Pesan Anda akan disimpan untuk pengantin.': 'Your message will be kept for the couple.',
    'Suara Anda direkam paling lama': 'Your voice is recorded for up to',
    'detik. Anda bisa minta pesan dihapus kapan saja.': 'seconds. You can ask for it to be deleted at any time.',
    'Pesan juga bisa diputar di film pesan suara untuk pengantin.': 'Your message may also be played in the couple’s voice-message film.',
    'Kamera depan tablet memotret Anda sekali saat mulai merekam, untuk pengantin.': 'The tablet’s front camera takes one photo of you as recording starts, for the couple.',
    'Suara Anda (maks.': 'Your voice (up to', 'detik) disimpan untuk pengantin dan bisa dihapus kapan saja.': 'seconds) is kept for the couple and can be deleted any time.',
    'Bisa diputar di film pesan suara pengantin.': 'It may be played in the couple’s voice-message film.',
    'Kamera tablet juga memotret Anda sekali.': 'The tablet camera also takes one photo of you.',
    'Wajah dan suara Anda (maks.': 'Your face and voice (up to',
    'Wajah dan suara Anda direkam untuk pengantin.': 'Your face and voice are recorded for the couple.',
    'Suara Anda direkam untuk pengantin.': 'Your voice is recorded for the couple.',
    'Suara saja, tanpa video': 'Voice only, no video',
    'Sebut nama Anda dulu. Tutup gagang kalau sudah selesai.': 'Say your name first. Hang up when you are done.',
    'Sebutkan nama Anda dulu, ya': 'Please say your name first',
    'Setelah bunyi tuut, sebutkan nama Anda, lalu sampaikan ucapan.': 'After the beep, say your name, then your message.',
    'Kalau sudah selesai, tutup gagangnya.': 'When you are done, hang up.',
    'Lihat ke kamera, ya': 'Look at the camera',
    'Taruh kembali gagangnya': 'Please hang up the handset',
    'Taruh kembali gagangnya di tempatnya, ya.': 'Please put the handset back.',
    'Boleh wajah Anda direkam?': 'May we record your face?',
    'Setuju, rekam video': 'Agree, record video',
    'Suara saja': 'Voice only',
    'Wajah dan suara Anda direkam paling lama': 'Your face and voice are recorded for up to',
    'detik, khusus untuk pengantin.': 'seconds, only for the couple.',
    'Anda bisa minta dihapus kapan saja lewat QR sesudah merekam.': 'You can ask for it to be deleted at any time with the QR code afterwards.',
    'Kalau tidak memilih dalam': 'If you do not choose within',
    'detik, hanya suara Anda yang direkam.': 'seconds, only your voice is recorded.',
    'Boleh wajah Anda direkam untuk pengantin?': 'May we record your face for the couple?',
    'Sentuh Setuju di layar. Kalau tidak memilih, hanya suara Anda yang direkam.': 'Touch Agree on the screen. If you do not choose, only your voice is recorded.',
    'Batal': 'Cancel', 'Setuju': 'I agree', 'Lewati': 'Skip', 'Selesai': 'Done', 'Kembali': 'Back', 'Selesai merekam': 'Stop recording', 'Kembali ke awal': 'Back to start',
    'Siapa yang menelepon?': 'Who is calling?',
    'Boleh dikosongkan.': 'Optional.',
    'Pindai QR undangan': 'Scan your invitation QR',
    'Tutup kamera': 'Close camera',
    'Tutup telepon': 'Hang up',
    'Sedang merekam': 'Recording',
    'Sudah pas pesannya?': 'Happy with your message?',
    '▶ Dengar dulu': '▶ Listen first',
    'Rekam ulang': 'Record again',
    'Kirim pesan': 'Send message',
    'Kalau tidak dipilih, pesan dikirim otomatis dalam 30 detik.': 'If you don’t choose, it is sent automatically in 30 seconds.',
    'Pesan suara untuk': 'A voice message for',
    'Bawa pulang: pindai untuk dengar lagi di rumah': 'Take it home: scan to listen again later',
    '▶ Dengar ulang': '▶ Listen again',
    'Mikrofon belum bisa dipakai': 'The microphone is not ready',
    'Bicara lewat gagang telepon': 'Speak into the handset',
    'Bicara dekat tablet': 'Speak close to the tablet',
    'Menyambungkan…': 'Connecting…',
    'Tuut… tuut…': 'Ring… ring…',
    'Sedang menyapa Anda…': 'Greeting you…',
    'Tuut!': 'Beep!',
    'Terima kasih!': 'Thank you!',
    'Pesan Anda sudah tersimpan untuk': 'Your message is saved for',
    'pengantin': 'the couple',
    'Terima kasih,': 'Thank you,',
    'dari': 'from',
    'dari seorang tamu': 'from a guest',
    'sisa': '', 'detik': 'seconds left',
    'Suaranya tidak terdengar. Coba rekam ulang lebih dekat ke gagang.': 'We could not hear you. Please record again, closer to the handset.',
    'Pesannya terlalu pendek. Silakan coba lagi.': 'The message is too short. Please try again.',
    'Untuk pengantin': 'For the couple',
    'Untuk orang tua mempelai': 'For the parents',
  };
  let lang = 'id';
  window.TPS_T = (s) => (lang === 'en' ? EN[s] ?? s : s);
  window.TPS_LANG = {
    get: () => lang,
    set(l) {
      lang = l === 'en' ? 'en' : 'id';
      document.documentElement.lang = lang;
      document.querySelectorAll('[data-t]').forEach((el) => {
        el.dataset.id ??= el.textContent.trim();
        el.textContent = window.TPS_T(el.dataset.id);
      });
      const n = document.querySelector('#guest-name');
      if (n) n.placeholder = lang === 'en' ? 'Your name' : 'Nama Anda';
      document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    },
  };
})();
