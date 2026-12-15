-- Migrasi: counter versi global untuk GET /muse-team/ping (spec OpenAPI 1.6.0).
-- JANGAN jalankan berkas ini ke Supabase live dari repo — migrasi live
-- tangan owner (SQL editor dashboard Supabase), sesudah Edge Function
-- muse-team di-deploy ulang dari main. Berkas ini hanya sumber migrasi.
--
-- DESAIN
-- - Satu baris counter di public.muse_version (id=1, version bigint).
--   Baris disegel 0 saat migrasi; nilai awal 0 = "belum ada penulisan".
-- - Trigger AFTER INSERT OR UPDATE pada public.muse_workspaces dan
--   public.muse_linked_workspaces menaikkan counter tepat 1 DALAM
--   TRANSAKSI YANG SAMA dengan penulisan dokumen. Tidak ada counter
--   in-memory di Edge Function (reset tiap cold start) dan tidak ada
--   panggilan REST kedua yang bisa gagal sesudah PATCH berhasil.
-- - Atomicity antar-penulisan bersamaan: UPDATE ... SET version =
--   version + 1 mengunci baris counter; transaksi bersamaan antre pada
--   kunci baris itu, masing-masing menaikkan tepat 1 — tidak ada kenaikan
--   yang hilang. (Optimistic locking revision di handler tetap menjadi
--   pengaman bentrok dokumen seperti sebelumnya.)
-- - INSERT (init studio baru) ikut menaikkan: studio baru adalah
--   penulisan. UPDATE hanya menaikkan bila ISI dokumen berubah
--   (muse_version_content): penulisan heartbeat lastSeen saat baca
--   (GET dengan lastSeen basi >60 detik) dan pencapan tokenExpiresAt
--   tidak membangunkan hook — hanya pesan/tugas/jadwal/berkas/perubahan
--   anggota yang menaikkan versi. Scheduler pg_cron (scheduler.sql) juga
--   ikut menaikkan lewat trigger yang sama saat tugas terjadwal
--   termaterialisasi, karena itu perubahan isi nyata.
-- - Aksi driveStatus/driveConnect/driveFinish/driveRetry TIDAK menyentuh
--   dokumen workspace (hanya tabel muse_drive_links) sehingga tidak
--   menaikkan versi — benar, karena bukan pesan/tugas/jadwal/berkas.
--
-- HAK AKSES (ikuti pola schema.sql / linked-schema.sql):
-- service_role boleh SELECT (dibaca handler ping via PostgREST) dan UPDATE
-- (dipakai trigger yang berjalan sebagai pemanggil, yaitu service_role).
-- Publik/anon/authenticated tidak mendapat apa pun; RLS aktif.
begin;
create table if not exists public.muse_version (
  id smallint primary key,
  version bigint not null default 0
);
insert into public.muse_version (id, version) values (1, 0)
on conflict (id) do nothing;
alter table public.muse_version enable row level security;
revoke all on public.muse_version from public, anon, authenticated;
grant select, update on public.muse_version to service_role;

-- Proyeksi isi dokumen tanpa field volatil yang berubah saat baca:
-- lastSeen (heartbeat baca) dan tokenExpiresAt/tokenIssuedAt (pencapan
-- tenggat token lama). Bila members bukan array (dokumen rusak), kembalikan
-- dokumen apa adanya supaya perbandingan tetap aman (bump bila berubah).
create or replace function public.muse_version_content(p_doc jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select case
    when jsonb_typeof(p_doc -> 'members') = 'array' then
      jsonb_set(p_doc, '{members}', coalesce(
        (select jsonb_agg(m - 'lastSeen' - 'tokenExpiresAt' - 'tokenIssuedAt')
         from jsonb_array_elements(p_doc -> 'members') as m),
        '[]'::jsonb))
    else p_doc
  end;
$$;

create or replace function public.bump_muse_version()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or public.muse_version_content(old.document) is distinct from public.muse_version_content(new.document) then
    update public.muse_version set version = version + 1 where id = 1;
  end if;
  return new;
end;
$$;

drop trigger if exists muse_version_on_workspace on public.muse_workspaces;
create trigger muse_version_on_workspace
  after insert or update on public.muse_workspaces
  for each row execute function public.bump_muse_version();
drop trigger if exists muse_version_on_linked_workspace on public.muse_linked_workspaces;
create trigger muse_version_on_linked_workspace
  after insert or update on public.muse_linked_workspaces
  for each row execute function public.bump_muse_version();
commit;
