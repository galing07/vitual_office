create table public.muse_workspaces (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0,
  document jsonb not null
);
alter table public.muse_workspaces enable row level security;
revoke all on public.muse_workspaces from public, anon, authenticated;
grant select, insert, update on public.muse_workspaces to service_role;
