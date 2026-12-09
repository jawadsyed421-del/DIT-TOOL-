-- Run this once in Supabase -> SQL Editor if you already ran setup.sql before live updates were added.
-- It turns on instant updates between the website and the phone app.
do $$
begin
  alter publication supabase_realtime add table public.app_state;
exception when duplicate_object then null;
end $$;
