create table if not exists public.app_state (
  store_id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.app_state enable row level security;

create policy "beta can read store state"
on public.app_state for select
to anon
using (char_length(store_id) between 8 and 80);

create policy "beta can create store state"
on public.app_state for insert
to anon
with check (char_length(store_id) between 8 and 80);

create policy "beta can update store state"
on public.app_state for update
to anon
using (char_length(store_id) between 8 and 80)
with check (char_length(store_id) between 8 and 80);

-- Esta política es suficiente para una beta cerrada. Antes de uso comercial,
-- reemplazar el acceso anónimo por autenticación y usuarios con roles.
