-- ============================================================================
-- Phase 3: Student-Side Discussion Deck & Live Collaborative Interaction
-- Tables: public.discussion_cards, public.discussion_responses
-- Aligned to live public.classes (id, name, owner_id, join_code, created_at)
-- and public.class_members (id, class_id, user_id, role, enrolled_at).
-- Security: Strict RLS (post-submission thread unlock enforced at DB level),
--           explicit authenticated grants (Supabase Oct 2026 model),
--           Realtime publication + REPLICA IDENTITY FULL + schema cache reload.
-- ============================================================================

create schema if not exists private;

revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 1. Core Tables
-- ----------------------------------------------------------------------------

create table if not exists public.discussion_cards (
  id uuid primary key default gen_random_uuid(),
  class_id uuid not null references public.classes(id) on delete cascade,
  created_by uuid not null references auth.users(id) on delete cascade,
  question text not null check (char_length(trim(question)) >= 3),
  probe_question text not null default '',
  answer_guide text not null default '',
  category text not null default 'General',
  is_published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.discussion_responses (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.discussion_cards(id) on delete cascade,
  class_id uuid not null references public.classes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  author_name text not null default '',
  response_text text not null check (char_length(trim(response_text)) >= 1),
  needs_clarification boolean not null default false,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint discussion_responses_card_user_unique unique (card_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 2. Indexes (All Foreign Keys, RLS Predicates, and Feed Ordering)
-- ----------------------------------------------------------------------------

create index if not exists discussion_cards_class_id_idx
  on public.discussion_cards (class_id);

create index if not exists discussion_cards_created_by_idx
  on public.discussion_cards (created_by);

create index if not exists discussion_cards_class_published_created_idx
  on public.discussion_cards (class_id, created_at desc)
  where is_published = true;

create index if not exists discussion_responses_card_id_idx
  on public.discussion_responses (card_id);

create index if not exists discussion_responses_class_id_idx
  on public.discussion_responses (class_id);

create index if not exists discussion_responses_user_id_idx
  on public.discussion_responses (user_id);

create index if not exists discussion_responses_card_submitted_idx
  on public.discussion_responses (card_id, submitted_at asc);

-- ----------------------------------------------------------------------------
-- 3. Automatic updated_at Triggers
-- ----------------------------------------------------------------------------

create or replace function private.set_discussion_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_discussion_cards_updated_at on public.discussion_cards;
create trigger trg_discussion_cards_updated_at
  before update on public.discussion_cards
  for each row
  execute function private.set_discussion_updated_at();

drop trigger if exists trg_discussion_responses_updated_at on public.discussion_responses;
create trigger trg_discussion_responses_updated_at
  before update on public.discussion_responses
  for each row
  execute function private.set_discussion_updated_at();

-- ----------------------------------------------------------------------------
-- 4. Non-Recursive Private RLS Helper Functions (Live Schema Compatible)
--    Uses public.classes.owner_id and case-insensitive public.class_members.role.
-- ----------------------------------------------------------------------------

create or replace function private.is_enrolled_class_member(p_class_id uuid)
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
  ) or exists (
    select 1
    from public.classes c
    where c.id = p_class_id
      and c.owner_id = (select auth.uid())
  );
$$;

create or replace function private.is_class_owner_or_teacher(p_class_id uuid)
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
      and lower(trim(coalesce(cm.role, ''))) = 'teacher'
  );
$$;

create or replace function private.card_belongs_to_class(p_card_id uuid, p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.discussion_cards dc
    where dc.id = p_card_id
      and dc.class_id = p_class_id
      and dc.is_published = true
  );
$$;

create or replace function private.has_submitted_discussion_response(p_card_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.discussion_responses dr
    where dr.card_id = p_card_id
      and dr.user_id = (select auth.uid())
  );
$$;

revoke execute on function private.is_enrolled_class_member(uuid) from public, anon;
revoke execute on function private.is_class_owner_or_teacher(uuid) from public, anon;
revoke execute on function private.card_belongs_to_class(uuid, uuid) from public, anon;
revoke execute on function private.has_submitted_discussion_response(uuid) from public, anon;

grant execute on function private.is_enrolled_class_member(uuid) to authenticated, service_role;
grant execute on function private.is_class_owner_or_teacher(uuid) to authenticated, service_role;
grant execute on function private.card_belongs_to_class(uuid, uuid) to authenticated, service_role;
grant execute on function private.has_submitted_discussion_response(uuid) to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 5. Enable Row Level Security & Explicit Table Grants (Supabase Oct 2026+)
-- ----------------------------------------------------------------------------

alter table public.discussion_cards enable row level security;
alter table public.discussion_responses enable row level security;

revoke all on public.discussion_cards, public.discussion_responses from anon;
grant select, insert, update, delete on public.discussion_cards, public.discussion_responses to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 6. RLS Policies: public.discussion_cards
--    - Teachers: Full CRUD on cards belonging to their own class
--    - Students: SELECT ONLY on published cards belonging to their enrolled class
-- ----------------------------------------------------------------------------

drop policy if exists discussion_cards_select_enrolled on public.discussion_cards;
create policy discussion_cards_select_enrolled
  on public.discussion_cards
  for select
  to authenticated
  using (
    (select private.is_class_owner_or_teacher(class_id))
    or (
      is_published = true
      and (select private.is_enrolled_class_member(class_id))
    )
  );

drop policy if exists discussion_cards_insert_teacher on public.discussion_cards;
create policy discussion_cards_insert_teacher
  on public.discussion_cards
  for insert
  to authenticated
  with check (
    (select auth.uid()) = created_by
    and (select private.is_class_owner_or_teacher(class_id))
  );

drop policy if exists discussion_cards_update_teacher on public.discussion_cards;
create policy discussion_cards_update_teacher
  on public.discussion_cards
  for update
  to authenticated
  using ((select private.is_class_owner_or_teacher(class_id)))
  with check ((select private.is_class_owner_or_teacher(class_id)));

drop policy if exists discussion_cards_delete_teacher on public.discussion_cards;
create policy discussion_cards_delete_teacher
  on public.discussion_cards
  for delete
  to authenticated
  using ((select private.is_class_owner_or_teacher(class_id)));

-- ----------------------------------------------------------------------------
-- 7. RLS Policies: public.discussion_responses
--    - Students: INSERT/UPDATE/DELETE own response for published cards in their class;
--                SELECT own response anytime, and SELECT classmates' responses for
--                a card ONLY AFTER submitting their own response to that card.
--    - Teachers: SELECT all responses (and moderate/delete if needed) for their class.
-- ----------------------------------------------------------------------------

drop policy if exists discussion_responses_select_unlocked on public.discussion_responses;
create policy discussion_responses_select_unlocked
  on public.discussion_responses
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_owner_or_teacher(class_id))
    or (
      (select private.is_enrolled_class_member(class_id))
      and (select private.has_submitted_discussion_response(card_id))
    )
  );

drop policy if exists discussion_responses_insert_member on public.discussion_responses;
create policy discussion_responses_insert_member
  on public.discussion_responses
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select private.is_enrolled_class_member(class_id))
    and (select private.card_belongs_to_class(card_id, class_id))
  );

drop policy if exists discussion_responses_update_own on public.discussion_responses;
create policy discussion_responses_update_own
  on public.discussion_responses
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (select private.is_enrolled_class_member(class_id))
    and (select private.card_belongs_to_class(card_id, class_id))
  );

drop policy if exists discussion_responses_delete_own_or_teacher on public.discussion_responses;
create policy discussion_responses_delete_own_or_teacher
  on public.discussion_responses
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    or (select private.is_class_owner_or_teacher(class_id))
  );

-- ----------------------------------------------------------------------------
-- 8. Realtime Broadcast & PostgREST Schema Cache Reload
-- ----------------------------------------------------------------------------

alter table public.discussion_cards replica identity full;
alter table public.discussion_responses replica identity full;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'discussion_cards'
    ) then
      alter publication supabase_realtime add table public.discussion_cards;
    end if;

    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'discussion_responses'
    ) then
      alter publication supabase_realtime add table public.discussion_responses;
    end if;
  end if;
end
$$;

notify pgrst, 'reload schema';
