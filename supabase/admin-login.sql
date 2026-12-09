-- DIT Tool Manager: admin login. Only the admin account can read or change the data.
--
-- BEFORE running this:
--   1. Supabase → Authentication → Users → "Add user" → "Create new user":
--      enter the admin email + password and tick "Auto Confirm User".
--   2. Supabase → Authentication → Sign In / Providers → turn OFF "Allow new users to sign up".
-- THEN run this whole file in SQL Editor → New query → Run.
--
-- Every account that exists at the moment you run this becomes an admin.
-- (Added another admin later? Run just the "insert into public.admin_users" line again.)

create table if not exists public.admin_users (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;

insert into public.admin_users (user_id)
select id from auth.users
on conflict do nothing;

create or replace function public.is_dit_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admin_users where user_id = auth.uid());
$$;
grant execute on function public.is_dit_admin() to authenticated;

-- main data: no more access without login
drop policy if exists "app can read"   on public.app_state;
drop policy if exists "app can create" on public.app_state;
drop policy if exists "app can update" on public.app_state;
drop policy if exists "admin can read"   on public.app_state;
drop policy if exists "admin can create" on public.app_state;
drop policy if exists "admin can update" on public.app_state;
revoke all on public.app_state from anon;

create policy "admin can read"   on public.app_state for select to authenticated using (id = 'dit' and public.is_dit_admin());
create policy "admin can create" on public.app_state for insert to authenticated with check (id = 'dit' and public.is_dit_admin());
create policy "admin can update" on public.app_state for update to authenticated
  using (id = 'dit' and public.is_dit_admin()) with check (id = 'dit' and public.is_dit_admin());
grant select, insert, update on public.app_state to authenticated;
revoke delete, truncate on public.app_state from authenticated;

-- save history: admin only
drop policy if exists "app can read history"   on public.app_state_history;
drop policy if exists "admin can read history" on public.app_state_history;
revoke all on public.app_state_history from anon;
create policy "admin can read history" on public.app_state_history for select to authenticated using (public.is_dit_admin());
grant select on public.app_state_history to authenticated;
revoke insert, update, delete, truncate on public.app_state_history from authenticated;

-- show who the admins are (just to check)
select u.email from public.admin_users a join auth.users u on u.id = a.user_id;
