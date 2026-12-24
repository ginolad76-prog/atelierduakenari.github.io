// Jadwal per kelompok tamu, satu aturan untuk undangan dan dasbor (di database: fungsi jadwal_untuk, supabase/pintu.sql).
// schedule[].groups dan rundown[].groups: hanya tamu dengan guests.grp yang cocok yang melihatnya; tanpa groups = semua tamu.
// Kalau acara utamanya sendiri tersembunyi bagi tamu ini, tanggalnya pindah ke acara pertama yang boleh ia lihat, supaya
// sampul, hitung mundur, dan pesan WA tidak menyebut acara yang bukan untuknya.
window.DK_JADWAL = (c, grup) => {
  const rapi = (v) => String(v ?? '').trim().toLowerCase();
  const boleh = (s) => !Array.isArray(s?.groups) || !s.groups.length || (!!rapi(grup) && s.groups.some((g) => rapi(g) === rapi(grup)));
  const semua = Array.isArray(c.schedule) ? c.schedule : [], schedule = semua.filter(boleh);
  const mulai = schedule.map((s) => s?.start).filter(Boolean).sort();
  const hari = (v) => String(v ?? '').slice(0, 10), tutup = semua.filter((s) => !boleh(s));
  const pindah = mulai.length && tutup.length && !mulai.includes(c.date) && (tutup.some((s) => s.start === c.date) || !mulai.some((m) => hari(m) === hari(c.date)));
  return { schedule, rundown: (Array.isArray(c.rundown) ? c.rundown : []).filter(boleh), date: pindah ? mulai[0] : c.date };
};
