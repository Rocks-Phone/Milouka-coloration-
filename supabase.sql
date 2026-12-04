-- Milouka Coloration — Supabase setup (paste in Supabase SQL Editor and Run)
-- Run this in the SAME project as Rock's Phone (or a new project).
-- The app syncs its whole state as ONE row (id = 1) in this table.
create table if not exists milouka_state (id int primary key, data jsonb not null, updated_at timestamptz not null default now());
alter table milouka_state enable row level security;
drop policy if exists "open" on milouka_state;
create policy "open" on milouka_state for all using (true) with check (true);
