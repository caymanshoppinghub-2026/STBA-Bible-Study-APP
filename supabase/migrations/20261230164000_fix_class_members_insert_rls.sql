-- ============================================================================
-- Migration: Replace public.class_members INSERT RLS Policy (No Self-Recursion)
-- Verified live schema:
--   public.classes       (id, name, owner_id, join_code, created_at)
--   public.class_members (id, class_id, user_id, role, enrolled_at)
--
-- Drops all existing INSERT policies on public.class_members and creates a
-- non-recursive policy allowing INSERT strictly when auth.uid() matches
-- public.classes.owner_id for the linked class_id.
-- ============================================================================

-- 1. Private schema & non-recursive owner-check helper (not exposed to Data API)
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

create or replace function private.is_class_owner(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and c.owner_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_class_owner(uuid) from public, anon;
grant execute on function private.is_class_owner(uuid) to authenticated, service_role;

-- 2. Supporting indexes for RLS predicate performance
create index if not exists idx_classes_owner_id
  on public.classes (owner_id);

create index if not exists idx_class_members_class_id
  on public.class_members (class_id);

-- 3. Enable RLS & drop ALL existing INSERT policies on public.class_members
alter table public.class_members enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'class_members'
      and cmd = 'INSERT'
  loop
    execute format('drop policy if exists %I on public.class_members', pol.policyname);
  end loop;
end $$;

-- 4. Create strict non-recursive INSERT policy matching public.classes.owner_id
create policy class_members_insert_by_class_owner
  on public.class_members
  for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and (select private.is_class_owner(class_id))
  );

-- 5. Ensure authenticated role has table INSERT privilege & refresh PostgREST cache
grant insert on public.class_members to authenticated;
notify pgrst, 'reload schema';
