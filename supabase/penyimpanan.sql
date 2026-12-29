-- Foto & musik undangan disimpan di Supabase Storage (bucket "undangan"), PUBLIK karena tamu harus bisa melihatnya.
-- Hanya pemilik acara yang bisa mengunggah, mengganti, atau menghapus file di folder <slug>/ miliknya. Aman diulang.
-- Foto tamu (booth, digicam, buku tamu) dan suara TETAP di Cloudflare R2 yang privat; bucket ini khusus isi undangan.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if; -- local test database without Supabase Storage
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('undangan', 'undangan', true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'audio/mpeg', 'audio/mp4', 'video/mp4'])
  on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists undangan_pemilik_lihat on storage.objects';
  execute $p$create policy undangan_pemilik_lihat on storage.objects for select to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_tulis on storage.objects';
  execute $p$create policy undangan_pemilik_tulis on storage.objects for insert to authenticated
    with check (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_ubah on storage.objects';
  execute $p$create policy undangan_pemilik_ubah on storage.objects for update to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))
    with check (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
  execute 'drop policy if exists undangan_pemilik_hapus on storage.objects';
  execute $p$create policy undangan_pemilik_hapus on storage.objects for delete to authenticated
    using (bucket_id = 'undangan' and exists (select 1 from public.events e where e.slug = (storage.foldername(name))[1] and e.owner = auth.uid()))$p$;
end $$;
