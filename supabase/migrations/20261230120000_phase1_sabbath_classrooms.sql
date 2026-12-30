-- ============================================================================
-- Phase 1 Shared Persistence: Sabbath School Interactive Classrooms
-- Tables: public.classes, public.enrollment_codes, public.class_members
-- Security: Row Level Security (RLS), non-recursive private helpers, explicit
--           table grants (Supabase Oct 2026 privilege model), and atomic join RPCs.
-- ============================================================================

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. Core Tables
-- ----------------------------------------------------------------------------

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text not null default '',
  teacher_id uuid not null references auth.users(id) on delete cascade,
  teacher_name text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.enrollment_codes (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  code text not null check (char_length(trim(code)) between 4 and 32),
  created_by uuid not null references auth.users(id) on delete cascade,
  is_active boolean not null default true,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.class_members (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null default 'Student',
  email text,
  role text not null default 'Student' check (role in ('Teacher', 'Student')),
  status text not null default 'Enrolled' check (status in ('Enrolled', 'Active', 'Active Now', 'Lesson Completed', 'Inactive')),
  progress smallint not null default 0 check (progress between 0 and 100),
  joined_via_code_id uuid references public.enrollment_codes(id) on delete set null,
  joined_at timestamptz not null default now(),
  last_active_at timestamptz not null default now(),
  constraint class_members_class_user_unique unique (class_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 2. Indexes (Foreign Keys, RLS Predicates, Case-Insensitive Unique Code)
-- ----------------------------------------------------------------------------

create index if not exists classes_teacher_id_idx
  on public.classes (teacher_id);

create index if not exists enrollment_codes_class_id_idx
  on public.enrollment_codes (class_id);

create index if not exists enrollment_codes_created_by_idx
  on public.enrollment_codes (created_by);

create unique index if not exists enrollment_codes_code_upper_uniq
  on public.enrollment_codes (upper(trim(code)));

create index if not exists enrollment_codes_active_code_idx
  on public.enrollment_codes (upper(trim(code)))
  where is_active = true;

create index if not exists class_members_class_id_idx
  on public.class_members (class_id);

create index if not exists class_members_user_id_idx
  on public.class_members (user_id);

create index if not exists class_members_joined_via_code_id_idx
  on public.class_members (joined_via_code_id);

-- ----------------------------------------------------------------------------
-- 3. Automatic updated_at Trigger on public.classes
-- ----------------------------------------------------------------------------

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_classes_set_updated_at on public.classes;
create trigger trg_classes_set_updated_at
  before update on public.classes
  for each row
  execute function private.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Non-Recursive Private RLS Helper Functions (Not Exposed to Data API)
-- ----------------------------------------------------------------------------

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
      and c.teacher_id = (select auth.uid())
  ) or exists (
    select 1
    from public.class_members cm
    where cm.class_id = p_class_id
      and cm.user_id = (select auth.uid())
      and cm.role = 'Teacher'
  );
$$;

create or replace function private.has_valid_enrollment_code(p_class_id uuid, p_code_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.enrollment_codes ec
    join public.classes c on c.id = ec.class_id
    where ec.id = p_code_id
      and ec.class_id = p_class_id
      and c.is_active = true
      and ec.is_active = true
      and (ec.expires_at is null or ec.expires_at > now())
      and (ec.max_uses is null or ec.uses_count < ec.max_uses)
  );
$$;

revoke execute on function private.is_class_member(uuid) from public, anon;
revoke execute on function private.is_class_teacher(uuid) from public, anon;
revoke execute on function private.has_valid_enrollment_code(uuid, uuid) from public, anon;

grant execute on function private.is_class_member(uuid) to authenticated, service_role;
grant execute on function private.is_class_teacher(uuid) to authenticated, service_role;
grant execute on function private.has_valid_enrollment_code(uuid, uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Enable Row Level Security & Explicit Table Grants (Supabase Oct 2026+)
-- ----------------------------------------------------------------------------

alter table public.classes enable row level security;
alter table public.enrollment_codes enable row level security;
alter table public.class_members enable row level security;

revoke all on public.classes, public.enrollment_codes, public.class_members from anon;
grant select, insert, update, delete on public.classes, public.enrollment_codes, public.class_members to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RLS Policies: public.classes
-- ----------------------------------------------------------------------------

drop policy if exists classes_select_member_or_teacher on public.classes;
create policy classes_select_member_or_teacher
  on public.classes
  for select
  to authenticated
  using (
    (select auth.uid()) = teacher_id
    or (select private.is_class_member(id))
  );

drop policy if exists classes_insert_teacher on public.classes;
create policy classes_insert_teacher
  on public.classes
  for insert
  to authenticated
  with check (
    (select auth.uid()) = teacher_id
  );

drop policy if exists classes_update_teacher on public.classes;
create policy classes_update_teacher
  on public.classes
  for update
  to authenticated
  using ((select auth.uid()) = teacher_id)
  with check ((select auth.uid()) = teacher_id);

drop policy if exists classes_delete_teacher on public.classes;
create policy classes_delete_teacher
  on public.classes
  for delete
  to authenticated
  using ((select auth.uid()) = teacher_id);

-- ----------------------------------------------------------------------------
-- 7. RLS Policies: public.enrollment_codes
-- ----------------------------------------------------------------------------

drop policy if exists enrollment_codes_select_class_access on public.enrollment_codes;
create policy enrollment_codes_select_class_access
  on public.enrollment_codes
  for select
  to authenticated
  using (
    (select private.is_class_teacher(class_id))
    or (select private.is_class_member(class_id))
  );

drop policy if exists enrollment_codes_insert_teacher on public.enrollment_codes;
create policy enrollment_codes_insert_teacher
  on public.enrollment_codes
  for insert
  to authenticated
  with check (
    (select private.is_class_teacher(class_id))
    and (select auth.uid()) = created_by
  );

drop policy if exists enrollment_codes_update_teacher on public.enrollment_codes;
create policy enrollment_codes_update_teacher
  on public.enrollment_codes
  for update
  to authenticated
  using ((select private.is_class_teacher(class_id)))
  with check ((select private.is_class_teacher(class_id)));

drop policy if exists enrollment_codes_delete_teacher on public.enrollment_codes;
create policy enrollment_codes_delete_teacher
  on public.enrollment_codes
  for delete
  to authenticated
  using ((select private.is_class_teacher(class_id)));

-- ----------------------------------------------------------------------------
-- 8. RLS Policies: public.class_members
-- ----------------------------------------------------------------------------

drop policy if exists class_members_select_same_class on public.class_members;
create policy class_members_select_same_class
  on public.class_members
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_member(class_id))
    or (select private.is_class_teacher(class_id))
  );

drop policy if exists class_members_insert_self on public.class_members;
create policy class_members_insert_self
  on public.class_members
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (
      (role = 'Teacher' and (select private.is_class_teacher(class_id)))
      or (
        role = 'Student'
        and joined_via_code_id is not null
        and (select private.has_valid_enrollment_code(class_id, joined_via_code_id))
      )
    )
  );

drop policy if exists class_members_update_self on public.class_members;
create policy class_members_update_self
  on public.class_members
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (
      role = 'Student'
      or (select private.is_class_teacher(class_id))
    )
  );

drop policy if exists class_members_update_teacher on public.class_members;
create policy class_members_update_teacher
  on public.class_members
  for update
  to authenticated
  using ((select private.is_class_teacher(class_id)))
  with check ((select private.is_class_teacher(class_id)));

drop policy if exists class_members_delete_self_or_teacher on public.class_members;
create policy class_members_delete_self_or_teacher
  on public.class_members
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_teacher(class_id))
  );

-- ----------------------------------------------------------------------------
-- 9. Secure Scoped RPCs: Validate Exact Join Code & Atomic Join Class
--    Prevents full-table enumeration of enrollment_codes while allowing any
--    authenticated student with a valid code to verify and join atomically.
-- ----------------------------------------------------------------------------

create or replace function public.validate_enrollment_code(p_code text)
returns table (
  is_valid boolean,
  reason text,
  code_id uuid,
  code text,
  class_id uuid,
  class_name text,
  teacher_name text,
  teacher_id uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_norm text := upper(trim(coalesce(p_code, '')));
  v_rec record;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if char_length(v_norm) < 4 then
    return query select false, 'Please enter a classroom code (at least 4 characters).', null::uuid, null::text, null::uuid, null::text, null::text, null::uuid;
    return;
  end if;

  select
    ec.id as ec_id,
    ec.code as ec_code,
    ec.is_active as ec_active,
    ec.expires_at as ec_expires_at,
    ec.max_uses as ec_max_uses,
    ec.uses_count as ec_uses_count,
    c.id as c_id,
    c.name as c_name,
    c.teacher_name as c_teacher_name,
    c.teacher_id as c_teacher_id,
    c.is_active as c_active
  into v_rec
  from public.enrollment_codes ec
  join public.classes c on c.id = ec.class_id
  where upper(trim(ec.code)) = v_norm
  limit 1;

  if not found then
    return query select false, 'No classroom found matching that code.', null::uuid, null::text, null::uuid, null::text, null::text, null::uuid;
    return;
  end if;

  if not v_rec.c_active or not v_rec.ec_active then
    return query select false, 'This classroom code is no longer active.', v_rec.ec_id, v_rec.ec_code, v_rec.c_id, v_rec.c_name, v_rec.c_teacher_name, v_rec.c_teacher_id;
    return;
  end if;

  if v_rec.ec_expires_at is not null and v_rec.ec_expires_at <= now() then
    return query select false, 'This classroom code has expired.', v_rec.ec_id, v_rec.ec_code, v_rec.c_id, v_rec.c_name, v_rec.c_teacher_name, v_rec.c_teacher_id;
    return;
  end if;

  if v_rec.ec_max_uses is not null and v_rec.ec_uses_count >= v_rec.ec_max_uses then
    return query select false, 'This classroom code has reached its enrollment limit.', v_rec.ec_id, v_rec.ec_code, v_rec.c_id, v_rec.c_name, v_rec.c_teacher_name, v_rec.c_teacher_id;
    return;
  end if;

  return query select true, 'Valid classroom code.', v_rec.ec_id, v_rec.ec_code, v_rec.c_id, v_rec.c_name, v_rec.c_teacher_name, v_rec.c_teacher_id;
end;
$$;

create or replace function public.join_class_by_code(
  p_code text,
  p_display_name text,
  p_email text default null
)
returns table (
  class_id uuid,
  class_name text,
  code text,
  member_id uuid,
  role text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_norm text := upper(trim(coalesce(p_code, '')));
  v_name text := coalesce(nullif(trim(p_display_name), ''), 'Student');
  v_ec record;
  v_existing_member uuid;
  v_assigned_role text;
  v_member_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select
    ec.id as ec_id,
    ec.code as ec_code,
    ec.is_active as ec_active,
    ec.expires_at as ec_expires_at,
    ec.max_uses as ec_max_uses,
    ec.uses_count as ec_uses_count,
    c.id as c_id,
    c.name as c_name,
    c.teacher_id as c_teacher_id,
    c.is_active as c_active
  into v_ec
  from public.enrollment_codes ec
  join public.classes c on c.id = ec.class_id
  where upper(trim(ec.code)) = v_norm
  for update of ec;

  if not found then
    raise exception 'Invalid classroom code. Please verify the code with your teacher.' using errcode = 'P0002';
  end if;

  if not v_ec.c_active or not v_ec.ec_active then
    raise exception 'This classroom code is no longer active.' using errcode = 'P0001';
  end if;

  if v_ec.ec_expires_at is not null and v_ec.ec_expires_at <= now() then
    raise exception 'This classroom code has expired.' using errcode = 'P0001';
  end if;

  select cm.id into v_existing_member
  from public.class_members cm
  where cm.class_id = v_ec.c_id
    and cm.user_id = v_uid;

  if v_existing_member is null and v_ec.ec_max_uses is not null and v_ec.ec_uses_count >= v_ec.ec_max_uses then
    raise exception 'This classroom code has reached its maximum number of enrollments.' using errcode = 'P0001';
  end if;

  v_assigned_role := case when v_ec.c_teacher_id = v_uid then 'Teacher' else 'Student' end;

  insert into public.class_members (
    class_id,
    user_id,
    display_name,
    email,
    role,
    status,
    joined_via_code_id,
    last_active_at
  )
  values (
    v_ec.c_id,
    v_uid,
    v_name,
    nullif(trim(coalesce(p_email, '')), ''),
    v_assigned_role,
    'Active Now',
    v_ec.ec_id,
    now()
  )
  on conflict (class_id, user_id)
  do update set
    display_name = excluded.display_name,
    email = coalesce(excluded.email, public.class_members.email),
    status = 'Active Now',
    last_active_at = now()
  returning id into v_member_id;

  if v_existing_member is null then
    update public.enrollment_codes
    set uses_count = uses_count + 1
    where id = v_ec.ec_id;
  end if;

  return query select v_ec.c_id, v_ec.c_name, v_ec.ec_code, v_member_id, v_assigned_role;
end;
$$;

revoke execute on function public.validate_enrollment_code(text) from public, anon;
revoke execute on function public.join_class_by_code(text, text, text) from public, anon;

grant execute on function public.validate_enrollment_code(text) to authenticated, service_role;
grant execute on function public.join_class_by_code(text, text, text) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 10. Realtime Broadcast Enablement & Immediate PostgREST Schema Cache Reload
--     Ensures INSERT / UPDATE / DELETE roster events (including class_id filter
--     on DELETE) stream live to enrolled clients and refreshes PostgREST immediately.
-- ----------------------------------------------------------------------------

alter table public.class_members replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'class_members'
    ) then
      alter publication supabase_realtime add table public.class_members;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'classes'
    ) then
      alter publication supabase_realtime add table public.classes;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
