create table public.muse_linked_workspaces (
 owner_id uuid primary key,
 revision bigint not null default 0,
 document jsonb not null
);
alter table public.muse_linked_workspaces enable row level security;
revoke all on public.muse_linked_workspaces from public, anon, authenticated;
grant select, insert, update on public.muse_linked_workspaces to service_role;
