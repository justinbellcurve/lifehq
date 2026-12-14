-- Data API access for user_data: signed-in users only (RLS still limits them to their own rows).
-- Newer projects don't grant table access to the API roles automatically, so grant it explicitly.
revoke all on public.user_data from anon;
grant select, insert, update, delete on public.user_data to authenticated;
