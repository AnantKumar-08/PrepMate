-- ===========================================================================
-- PrepTrack · 0003 · Row Level Security
-- Run after 0002_functions_triggers.sql.
--
-- Every user-owned table is protected. A user can read, insert, update and
-- delete only rows where user_id = auth.uid(). New rows must also carry the
-- caller's own user_id (WITH CHECK), so a forged user_id is rejected.
-- profiles is keyed by id, so it gets its own equivalent policies.
-- ===========================================================================

-- Lock down anon by default. The browser uses the authenticated role only
-- after sign-in; every request still goes through RLS.
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- ---------------------------------------------------------------------------
-- profiles
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles for delete to authenticated
  using ((select auth.uid()) = id);

-- ---------------------------------------------------------------------------
-- All tables with a user_id column
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
  tables text[] := array[
    'syllabuses',
    'syllabus_subjects',
    'syllabus_chapters',
    'syllabus_topics',
    'academic_goals',
    'subjects',
    'topics',
    'goal_syllabus_topics',
    'ai_plan_generations',
    'study_plan_days',
    'study_plan_items',
    'study_tasks',
    'topic_mastery',
    'mock_tests',
    'mock_test_subject_scores',
    'revisions',
    'focus_sessions',
    'study_notes',
    'bookmarks',
    'mistake_book',
    'exam_dates',
    'study_journal'
  ];
begin
  foreach t in array tables loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "owner_all" on public.%I', t);
    execute format(
      'create policy "owner_all" on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',
      t
    );
  end loop;
end
$$;
