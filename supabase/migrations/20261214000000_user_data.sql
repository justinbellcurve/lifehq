-- LifeHQ key-value sync: one row per (user, key), e.g. ('…', 'trips', [...]).
-- The app writes updated_at from the device that made the change; the trigger below keeps the
-- newest write, so an offline device that syncs late can't overwrite newer data (last write wins).

create table public.user_data (
  user_id    uuid        not null references auth.users (id) on delete cascade,
  key        text        not null,
  value      jsonb,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);

alter table public.user_data enable row level security;

create policy "Read own rows" on public.user_data
  for select to authenticated using ((select auth.uid()) = user_id);

create policy "Insert own rows" on public.user_data
  for insert to authenticated with check ((select auth.uid()) = user_id);

create policy "Update own rows" on public.user_data
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create policy "Delete own rows" on public.user_data
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Last write wins: skip an update that is older than the stored row.
create function public.user_data_keep_newest() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.updated_at < old.updated_at then
    return null;
  end if;
  return new;
end;
$$;

create trigger user_data_keep_newest
  before update on public.user_data
  for each row execute function public.user_data_keep_newest();

-- Realtime: broadcast row changes (Realtime applies the RLS policies above per subscriber).
alter publication supabase_realtime add table public.user_data;
