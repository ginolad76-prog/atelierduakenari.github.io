-- Sakelar "tutup sementara" per layanan (isi.tutup di sakelar_versi, diatur dari dasbor Akun > Website).
-- Dijaga di tabel, jadi berlaku untuk semua jalan masuk: HP tamu, tablet, remote kru, dan halaman lama yang masih terbuka.
-- Kode PT503 dijawab server sebagai HTTP 503 (coba lagi nanti), bukan 400: antrean di HP dan tablet menyimpan kirimannya lalu mencoba lagi.
-- Butuh sakelar.sql, audio.sql, digicam.sql, kuis.sql, layar.sql. Aman diulang.
create or replace function public.tutup__jaga() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce((select s.isi -> 'tutup' from public.sakelar_versi s order by s.versi desc limit 1) ? tg_argv[0], false) then
    raise exception '% sedang ditutup sementara. Coba lagi nanti.', tg_argv[1] using errcode = 'PT503';
  end if;
  return new;
end $$;
revoke all on function public.tutup__jaga() from public, anon, authenticated;

drop trigger if exists tutup_halo on public.audio_messages;
create trigger tutup_halo before insert on public.audio_messages for each row execute function public.tutup__jaga('telepon-pesan-suara', 'Halo, Pengantin!');
drop trigger if exists tutup_digicam on public.digicam_photos;
create trigger tutup_digicam before insert on public.digicam_photos for each row execute function public.tutup__jaga('qr-digicam', 'QR Digicam');
drop trigger if exists tutup_kuis_peserta on public.kuis_peserta;
create trigger tutup_kuis_peserta before insert on public.kuis_peserta for each row execute function public.tutup__jaga('kuis-pengantin', 'Kuis Pengantin');
drop trigger if exists tutup_kuis_jawab on public.kuis_jawab;
create trigger tutup_kuis_jawab before insert on public.kuis_jawab for each row execute function public.tutup__jaga('kuis-pengantin', 'Kuis Pengantin');
-- Menyiapkan kode kuis dan mengulang kuis (tahap 'tutup') tetap boleh; yang berhenti adalah menjalankannya.
drop trigger if exists tutup_kuis_sesi on public.kuis_sesi;
create trigger tutup_kuis_sesi before update of tahap, soal_ke on public.kuis_sesi for each row when (new.tahap <> 'tutup') execute function public.tutup__jaga('kuis-pengantin', 'Kuis Pengantin');
-- Layar sambutan ('diam') selalu boleh, supaya proyektor bisa ditenangkan kapan saja.
drop trigger if exists tutup_layar on public.layar_keadaan;
create trigger tutup_layar before insert or update of mode on public.layar_keadaan for each row when (new.mode <> 'diam') execute function public.tutup__jaga('layar-acara', 'Layar Acara');
drop trigger if exists tutup_undian on public.layar_undian;
create trigger tutup_undian before insert on public.layar_undian for each row execute function public.tutup__jaga('layar-acara', 'Layar Acara');
