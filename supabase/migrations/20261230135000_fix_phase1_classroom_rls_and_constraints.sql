-- ============================================================================
-- Phase 1 Classroom RLS, Constraints & Grants Repair (Live-Schema Aligned)
-- Target live tables:
--   public.classes          (id, name, owner_id, join_code, created_at)
--   public.enrollment_codes (code, class_id, expires_at, created_at)
--   public.class_members    (id, class_id, user_id, role, enrolled_at)
--
-- Fixes 400 Bad Request / 42501 RLS / 42P17 recursive policy / 23502 NOT NULL
-- errors during Teacher class creation, Student join-code validation, and
-- Realtime roster sync. Safe and idempotent to run in Supabase SQL Editor.
-- ============================================================================

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. Safe Defaults & Column Constraints (Prevents 23502 NOT NULL 400 errors)
-- ----------------------------------------------------------------------------
alter table public.classes
  alter column id set default gen_random_uuid(),
  alter column created_at set default now();

alter table public.enrollment_codes
  alter column created_at set default now(),
  alter column expires_at drop not null;

alter table public.class_members
  alter column id set default gen_random_uuid(),
  alter column enrolled_at set default now();

-- Ensure unique membership per (class_id, user_id)
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.class_members'::regclass
      and contype = 'u'
      and conname = 'class_members_class_id_user_id_key'
  ) and not exists (
    select 1
    from pg_index i
    join pg_attribute a1 on a1.attrelid = i.indrelid and a1.attnum = i.indkey[0]
    join pg_attribute a2 on a2.attrelid = i.indrelid and a2.attnum = i.indkey[1]
    where i.indrelid = 'public.class_members'::regclass
      and i.indisunique = true
      and i.indnatts = 2
      and ((a1.attname = 'class_id' and a2.attname = 'user_id')
        or (a1.attname = 'user_id' and a2.attname = 'class_id'))
  ) then
    alter table public.class_members
      add constraint class_members_class_id_user_id_key unique (class_id, user_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. Performance & Foreign-Key Indexes (RLS Predicate Columns)
-- ----------------------------------------------------------------------------
create index if not exists idx_classes_owner_id on public.classes (owner_id);
create index if not exists idx_classes_join_code_upper on public.classes (upper(trim(join_code)));
create index if not exists idx_enrollment_codes_class_id on public.enrollment_codes (class_id);
create index if not exists idx_enrollment_codes_code_upper on public.enrollment_codes (upper(trim(code)));
create index if not exists idx_class_members_class_id on public.class_members (class_id);
create index if not exists idx_class_members_user_id on public.class_members (user_id);

-- ----------------------------------------------------------------------------
-- 3. Non-Recursive Private RLS Helper Functions (Not Exposed to Data API)
-- ----------------------------------------------------------------------------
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

create or replace function private.is_class_member(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
  );
$$;

create or replace function private.is_class_teacher(p_class_id uuid)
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
  ) or exists (
    select 1
    from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and lower(coalesce(cm.role, '')) = 'teacher'
  );
$$;

create or replace function private.has_active_enrollment_code(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollment_codes ec
    where (select auth.uid()) is not null
      and ec.class_id = p_class_id
      and (ec.expires_at is null or ec.expires_at > now())
  );
$$;

revoke execute on function private.is_class_owner(uuid) from public, anon;
revoke execute on function private.is_class_member(uuid) from public, anon;
revoke execute on function private.is_class_teacher(uuid) from public, anon;
revoke execute on function private.has_active_enrollment_code(uuid) from public, anon;

grant execute on function private.is_class_owner(uuid) to authenticated, service_role;
grant execute on function private.is_class_member(uuid) to authenticated, service_role;
grant execute on function private.is_class_teacher(uuid) to authenticated, service_role;
grant execute on function private.has_active_enrollment_code(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Enable RLS & Clear Any Legacy/Conflicting Policies on All 3 Tables
-- ----------------------------------------------------------------------------
alter table public.classes enable row level security;
alter table public.enrollment_codes enable row level security;
alter table public.class_members enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('classes', 'enrollment_codes', 'class_members')
  loop
    execute format('drop policy if exists %I on %I.%I', pol.policyname, pol.schemaname, pol.tablename);
  end loop;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Clean Non-Recursive RLS Policies: public.classes
-- ----------------------------------------------------------------------------
create policy classes_select_authenticated
  on public.classes
  for select
  to authenticated
  using (
    (select auth.uid()) = owner_id
    or (select private.is_class_member(id))
    or (select private.has_active_enrollment_code(id))
  );

create policy classes_insert_owner
  on public.classes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
  );

create policy classes_update_owner
  on public.classes
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy classes_delete_owner
  on public.classes
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

-- ----------------------------------------------------------------------------
-- 6. Clean Non-Recursive RLS Policies: public.enrollment_codes
-- ----------------------------------------------------------------------------
create policy enrollment_codes_select_authenticated
  on public.enrollment_codes
  for select
  to authenticated
  using (
    (select private.is_class_teacher(class_id))
    or expires_at is null
    or expires_at > now()
  );

create policy enrollment_codes_insert_teacher
  on public.enrollment_codes
  for insert
  to authenticated
  with check (
    (select private.is_class_teacher(class_id))
  );

create policy enrollment_codes_update_teacher
  on public.enrollment_codes
  for update
  to authenticated
  using ((select private.is_class_teacher(class_id)))
  with check ((select private.is_class_teacher(class_id)));

create policy enrollment_codes_delete_teacher
  on public.enrollment_codes
  for delete
  to authenticated
  using ((select private.is_class_teacher(class_id)));

-- ----------------------------------------------------------------------------
-- 7. Clean Non-Recursive RLS Policies: public.class_members
-- ----------------------------------------------------------------------------
create policy class_members_select_class
  on public.class_members
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_member(class_id))
    or (select private.is_class_owner(class_id))
  );

create policy class_members_insert_owner_or_student_self
  on public.class_members
  for insert
  to authenticated
  with check (
    (select private.is_class_owner(class_id))
    or (
      (select auth.uid()) = user_id
      and lower(coalesce(role, 'student')) = 'student'
      and (select private.has_active_enrollment_code(class_id))
    )
  );

create policy class_members_update_self_or_teacher
  on public.class_members
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_teacher(class_id))
  )
  with check (
    (select private.is_class_teacher(class_id))
    or (
      (select auth.uid()) = user_id
      and lower(coalesce(role, 'student')) = 'student'
    )
  );

create policy class_members_delete_self_or_teacher
  on public.class_members
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_teacher(class_id))
  );

-- ----------------------------------------------------------------------------
-- 8. Explicit Table Grants (Supabase Privilege Model) & Realtime Sync
-- ----------------------------------------------------------------------------
revoke all on public.classes, public.enrollment_codes, public.class_members from anon;
grant select, insert, update, delete on public.classes, public.enrollment_codes, public.class_members to authenticated;

alter table public.class_members replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'class_members'
    ) then
      alter publication supabase_realtime add table public.class_members;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'classes'
    ) then
      alter publication supabase_realtime add table public.classes;
    end if;
  end if;
end $$;

-- Reload PostgREST schema cache immediately
notify pgrst, 'reload schema';
