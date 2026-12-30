-- ============================================================================
-- Migration: Move stba_recall_state Out of auth.users.raw_user_meta_data (JWT)
-- Reason: Storing large recall snapshots (44 KB+) inside user_metadata bloats
--         Supabase Authorization Bearer JWTs beyond PostgREST/Envoy HTTP header
--         limits, causing every /rest/v1/* request to fail with HTTP 400
--         (text/plain "Bad Request") before reaching PostgREST or Postgres.
-- Solution: Persist recall snapshots in public.user_recall_state with strict
--           owner-only RLS, copy all existing blobs safely, then strip the
--           stba_recall_state key from auth.users.raw_user_meta_data.
-- ============================================================================

create table if not exists public.user_recall_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  snapshot jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.user_recall_state enable row level security;

revoke all on public.user_recall_state from anon;
grant select, insert, update, delete on public.user_recall_state to authenticated, service_role;

drop policy if exists user_recall_state_select_own on public.user_recall_state;
create policy user_recall_state_select_own
  on public.user_recall_state
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists user_recall_state_insert_own on public.user_recall_state;
create policy user_recall_state_insert_own
  on public.user_recall_state
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists user_recall_state_update_own on public.user_recall_state;
create policy user_recall_state_update_own
  on public.user_recall_state
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists user_recall_state_delete_own on public.user_recall_state;
create policy user_recall_state_delete_own
  on public.user_recall_state
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

-- 1. Safely copy any existing stba_recall_state snapshots out of auth.users metadata
insert into public.user_recall_state (user_id, snapshot, updated_at)
select
  u.id,
  u.raw_user_meta_data -> 'stba_recall_state',
  now()
from auth.users u
where u.raw_user_meta_data ? 'stba_recall_state'
  and jsonb_typeof(u.raw_user_meta_data -> 'stba_recall_state') = 'object'
on conflict (user_id) do update
set
  snapshot = excluded.snapshot,
  updated_at = now();

-- 2. Strip stba_recall_state from auth.users.raw_user_meta_data so JWTs stay compact (< 1 KB)
update auth.users
set raw_user_meta_data = raw_user_meta_data - 'stba_recall_state'
where raw_user_meta_data ? 'stba_recall_state';

notify pgrst, 'reload schema';
