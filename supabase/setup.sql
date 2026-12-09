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

-- ===== Save history (same as history.sql) =====
-- DIT Tool Manager: save history (undo). Run once in Supabase → SQL Editor → New query → Run.
-- Every time the data is saved, the database keeps a copy (the last 300 saves).
-- The app's Backup tab → "Restore an earlier version" lists them and can bring any of them back.

create table if not exists public.app_state_history (
  id        bigserial   primary key,
  version   integer     not null,
  data      jsonb       not null,
  saved_at  timestamptz not null default now()
);

alter table public.app_state_history enable row level security;

drop policy if exists "app can read history" on public.app_state_history;
create policy "app can read history" on public.app_state_history for select to anon using (true);

-- The app can only read the history; only the database itself writes to it.
revoke insert, update, delete, truncate on public.app_state_history from anon, authenticated;
grant select on public.app_state_history to anon;

create or replace function public.keep_app_state_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.app_state_history (version, data) values (new.version, new.data);
  delete from public.app_state_history
   where id <= (select id from public.app_state_history order by id desc offset 300 limit 1);
  return new;
end;
$$;

drop trigger if exists app_state_history_trigger on public.app_state;
create trigger app_state_history_trigger
  after insert or update on public.app_state
  for each row execute function public.keep_app_state_history();

-- Save the current data as the first history entry.
insert into public.app_state_history (version, data)
select version, data from public.app_state where id = 'dit';
