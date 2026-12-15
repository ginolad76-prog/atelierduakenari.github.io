-- Membatalkan Pesanan & Uang: menghapus fungsi, tabel (pesanan, tagihan, pembayaran, aturan), dan nomor urut. Tidak menyentuh events/guests.
-- PERINGATAN: catatan pembayaran & foto bukti ikut terhapus. Ekspor dulu bila sudah dipakai sungguhan.
drop function if exists public.pesanan_buat(uuid, text, text, date, bigint, bigint), public.tagihan_tambah(uuid, text, bigint, date),
  public.bayar_catat(uuid, bigint, text, text), public.bayar_putus(uuid, boolean, text), public.pesanan_batal(uuid, boolean), public.bayar_foto(uuid),
  public.pesanan_klien(text), public.bayar_bukti(text, uuid, bigint, text),
  public.uang__segarkan(uuid), public.uang__tagih(uuid, text, text, bigint, date), public.uang__nomor(text, regclass);
drop table if exists public.pembayaran, public.tagihan, public.pesanan, public.uang_aturan;
drop sequence if exists public.uang_no_invoice, public.uang_no_kuitansi;
