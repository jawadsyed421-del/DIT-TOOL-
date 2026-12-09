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
