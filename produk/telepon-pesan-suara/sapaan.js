// Nama layanan "Halo, Pengantin!" (keputusan pemilik 17 Des 2026). Sapaan ikut jenis acara (config.jenis, sama dengan undangan); kosong = nikah.
window.TPS_SAPA = (jenis) => {
  const s = {
    birthday: ['Halo, yang Berulang Tahun!', 'yang berulang tahun', 'the birthday star'],
    religious_family: ['Halo, Keluarga!', 'keluarga', 'the family'],
    milestone: ['Halo, yang Dirayakan!', 'yang dirayakan', 'the guest of honour'],
    corporate_community: ['Halo, Penyelenggara!', 'penyelenggara', 'the hosts'],
  }[jenis] || ['Halo, Pengantin!', 'pengantin', 'the couple'];
  return { nama: s[0], ket: `pesan suara untuk ${s[1]}`, ket_en: `a voice message for ${s[2]}` };
};
