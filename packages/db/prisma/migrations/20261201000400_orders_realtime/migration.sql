-- Live order updates for the console (P1-10).
-- Staff browsers subscribe to Supabase Realtime changes on `orders`. Realtime only sends rows the
-- signed-in user may SELECT, so add one narrow read policy: active staff of the order's store.
-- The API stays the only writer; no insert/update/delete policies exist.
-- The helper lives in a non-exposed schema so it cannot be called through the REST API.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.is_store_staff(p_store uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.staff_members s
    where s.store_id = p_store and s.user_id = (select auth.uid()) and s.active
  );
$$;

revoke execute on function private.is_store_staff(uuid) from public, anon;
grant execute on function private.is_store_staff(uuid) to authenticated;

create policy "Staff can read their store's orders"
  on public.orders for select to authenticated
  using ((select private.is_store_staff(store_id)));

alter publication supabase_realtime add table public.orders;
