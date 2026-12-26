// Isi dua nilai ini setelah project Supabase dibuat. Kosong = mode DEMO (data contoh, RSVP & ucapan disimpan di HP tamu saja).
// Anon/publishable key aman ditaruh di sini; keamanan dijaga oleh Row Level Security + fungsi RPC di supabase/schema.sql.
// JANGAN pernah menaruh service_role key di file ini.
window.UNDANGAN_CONFIG = {
  SUPABASE_URL: 'https://trqjrhgtvvfviwcdhccp.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_u1ddXj_2pbs27cqPpJi9Zg_Q78So7lr',
  // Sejak Des 2026 data Kenari ada di schema "kenari" project bersama "Usaha Koi & Kenari".
  // Setiap panggilan /rest/v1 wajib membawa dua header ini; tanpa itu permintaan jatuh ke schema Tjap Dua Koi.
  // Client ID Google (boleh terlihat publik), dipakai tombol "Lanjutkan dengan Google" di dasbor pemilik. Kosong = tombol tidak tampil.
  GOOGLE_CLIENT_ID: '510893375435-e9k5qogupigk6l2k4ngb7i4hn4d1rp1k.apps.googleusercontent.com',
  SKEMA: { 'Accept-Profile': 'kenari', 'Content-Profile': 'kenari' },
};
