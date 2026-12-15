begin;
create extension if not exists pg_cron;
create schema if not exists muse_internal;
revoke all on schema muse_internal from public,anon,authenticated;

create or replace function muse_internal.advance_jobs(doc jsonb, at_time timestamptz)
returns jsonb language plpgsql set search_path = '' as $$
declare
 j jsonb; t jsonb; item jsonb; pos int:=0; tid uuid;
 ms bigint:=(extract(epoch from at_time)*1000)::bigint;
 due bigint; period bigint; seq bigint:=(doc->>'seq')::bigint;
begin
 for j in select value from jsonb_array_elements(coalesce(doc->'schedules','[]'::jsonb)) loop
  if (j->>'active')::boolean and (j->>'nextAt')::bigint<=ms then
   due:=(j->>'nextAt')::bigint;
   period:=case j->>'repeat' when 'daily' then 86400000 when 'weekly' then 604800000 else 0 end;
   if period>0 then due:=due+((ms-due)/period)*period; end if;
   tid:=gen_random_uuid(); seq:=seq+1;
   t:=(j->'template')||jsonb_build_object('id',tid,'status','queued','created',at_time,'scheduledFor',due,'scheduleId',j->>'id','hops',0);
   item:=jsonb_build_object('id',seq,'room',t->>'room','actor',j->>'creator','body','Tugas terjadwal · '||(t->>'title'),'task',tid,'kind','event','mentions',jsonb_build_array(t->>'assignee'),'at',at_time);
   doc:=jsonb_set(doc,'{tasks}',(doc->'tasks')||jsonb_build_array(t));
   doc:=jsonb_set(doc,'{messages}',(doc->'messages')||jsonb_build_array(item));
   doc:=jsonb_set(doc,'{seq}',to_jsonb(seq));
   doc:=jsonb_set(doc,array['schedules',pos::text],j||jsonb_build_object('active',period>0,'lastRun',due,'nextAt',due+period));
  end if;
  pos:=pos+1;
 end loop;
 return doc;
end $$;

create or replace function muse_internal.tick()
returns void language plpgsql set search_path='' as $$
declare ms jsonb:=jsonb_build_object('ms',(extract(epoch from now())*1000)::bigint);
begin
 update public.muse_workspaces set document=muse_internal.advance_jobs(document,now()),revision=revision+1
 where jsonb_path_exists(document,'$.schedules[*] ? (@.active == true && @.nextAt <= $ms)',ms);
 update public.muse_linked_workspaces set document=muse_internal.advance_jobs(document,now()),revision=revision+1
 where jsonb_path_exists(document,'$.schedules[*] ? (@.active == true && @.nextAt <= $ms)',ms);
end $$;
revoke all on function muse_internal.tick(),muse_internal.advance_jobs(jsonb,timestamptz) from public,anon,authenticated;
select cron.schedule('ruang-muse-tugas-terjadwal','* * * * *','select muse_internal.tick()');
commit;
