-- DIT Tool Manager: run this once in Supabase → SQL Editor → New query → Run.
-- It creates one table that holds all the Tool Manager data.
-- There is no login: the app reads and saves this one row directly.

create table if not exists public.app_state (
  id          text primary key,
  data        jsonb       not null default '{"tools": []}'::jsonb,
  version     integer     not null default 1,
  updated_at  timestamptz not null default now()
);

alter table public.app_state enable row level security;

drop policy if exists "app can read"   on public.app_state;
drop policy if exists "app can insert" on public.app_state;
drop policy if exists "app can update" on public.app_state;

-- The app may only touch the single "dit" row.
create policy "app can read"   on public.app_state for select to anon using (id = 'dit');
create policy "app can insert" on public.app_state for insert to anon with check (id = 'dit');
create policy "app can update" on public.app_state for update to anon using (id = 'dit') with check (id = 'dit');

-- The whole data row can never be deleted from the app.
revoke delete, truncate on public.app_state from anon, authenticated;

-- Live updates: let the app be told the moment the data changes (website <-> phone in about a second).
do $$
begin
  alter publication supabase_realtime add table public.app_state;
exception when duplicate_object then null;
end $$;
