begin;
create extension if not exists pg_net with schema extensions;
create table if not exists public.muse_drive_links (
 studio text primary key, pending jsonb, credentials text, folder text, folder_name text,
 archive_id text, last_digest text, last_revision bigint default -1 not null,
 last_sync timestamptz, error text, next_try timestamptz default now() not null,
 lease uuid, lease_until timestamptz, started boolean not null default false
);
create table if not exists public.muse_drive_files (
 studio text not null references public.muse_drive_links(studio), local_id uuid not null,
 remote_id text not null, primary key(studio,local_id)
);
alter table public.muse_drive_links enable row level security;
alter table public.muse_drive_files enable row level security;
revoke all on public.muse_drive_links,public.muse_drive_files from public,anon,authenticated;
grant select, insert, update, delete on public.muse_drive_links,public.muse_drive_files to service_role;
create or replace function muse_internal.queue_drive() returns void language plpgsql set search_path='' as $$
declare job record;
begin
 for job in
  with due as (
   select d.studio from public.muse_drive_links d
   left join public.muse_linked_workspaces w on d.studio='muse_linked_workspaces/'||w.owner_id
   left join public.muse_workspaces g on d.studio='muse_workspaces/'||g.owner_id
   where d.credentials is not null and d.last_revision<coalesce(w.revision,g.revision,-1)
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
revoke all on function muse_internal.queue_drive() from public,anon,authenticated;
select cron.schedule('ruang-muse-drive','* * * * *','select muse_internal.queue_drive()');
commit;
