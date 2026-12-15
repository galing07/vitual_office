-- Migrasi: Pemisahan content_version dari revision agar heartbeat kehadiran
-- (lastSeen, statusNote, statusState) TIDAK memicu sinkronisasi Google Drive tiap menit.
-- Catatan jujur: Edge Function muse-team mengakses Postgres melalui PostgREST HTTP
-- stateless (tanpa listener LISTEN/NOTIFY persisten), jadi trigger ini sengaja
-- TIDAK memancarkan pg_notify yang tidak berkonsumen.
-- Terapkan di Supabase SQL Editor sesudah ping-version.sql.
begin;

alter table public.muse_workspaces
  add column if not exists content_version bigint not null default 0;
alter table public.muse_linked_workspaces
  add column if not exists content_version bigint not null default 0;

-- Inisialisasi nilai content_version mengikuti revision saat migrasi diterapkan.
update public.muse_workspaces set content_version = revision where content_version = 0 and revision > 0;
update public.muse_linked_workspaces set content_version = revision where content_version = 0 and revision > 0;

-- Proyeksi konten bersih (abaikan field volatil kehadiran & token stamp).
create or replace function public.muse_version_content(p_doc jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select case
    when jsonb_typeof(p_doc -> 'members') = 'array' then
      jsonb_set(p_doc, '{members}', coalesce(
        (select jsonb_agg(m - 'lastSeen' - 'tokenExpiresAt' - 'tokenIssuedAt' - 'statusNote' - 'statusState' - 'statusUpdatedAt')
         from jsonb_array_elements(p_doc -> 'members') as m),
        '[]'::jsonb))
    else p_doc
  end;
$$;

-- Trigger BEFORE INSERT OR UPDATE: naikkan content_version per studio HANYA bila
-- isi nyata berubah (pesan, tugas, rapat, pelajaran, berkas, profil).
create or replace function public.muse_on_workspace_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT'
     or public.muse_version_content(old.document) is distinct from public.muse_version_content(new.document) then
    new.content_version := coalesce(old.content_version, 0) + 1;
  end if;
  return new;
end;
$$;

drop trigger if exists muse_workspace_realtime on public.muse_workspaces;
create trigger muse_workspace_realtime
  before insert or update on public.muse_workspaces
  for each row execute function public.muse_on_workspace_write();

drop trigger if exists muse_linked_workspace_realtime on public.muse_linked_workspaces;
create trigger muse_linked_workspace_realtime
  before insert or update on public.muse_linked_workspaces
  for each row execute function public.muse_on_workspace_write();

-- Perbarui queue_drive agar HANYA memicu sinkronisasi Drive ketika content_version
-- naik (bukan setiap heartbeat lastSeen 60 detik).
create or replace function muse_internal.queue_drive() returns void language plpgsql set search_path='' as $$
declare job record;
begin
 for job in
  with due as (
   select d.studio from public.muse_drive_links d
   left join public.muse_linked_workspaces w on d.studio='muse_linked_workspaces/'||w.owner_id
   left join public.muse_workspaces g on d.studio='muse_workspaces/'||g.owner_id
   where d.credentials is not null and d.last_revision<coalesce(w.content_version,g.content_version,-1)
   and d.next_try<=now() and coalesce(d.lease_until,'epoch')<now() order by d.next_try limit 8 for update of d skip locked
  )
  update public.muse_drive_links d set lease=gen_random_uuid(),started=false,lease_until=now()+interval '4 minutes'
  from due where d.studio=due.studio returning d.studio,d.lease
 loop
  perform net.http_post(url:='https://YOUR_PROJECT_REF.supabase.co/functions/v1/muse-team/drive-sync',
   headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||job.lease),
   body:=jsonb_build_object('studio',job.studio),timeout_milliseconds:=90000);
 end loop;
end $$;

commit;
