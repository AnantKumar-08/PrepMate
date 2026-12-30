-- ===========================================================================
-- PrepTrack · 0002 · Functions and triggers
-- Run after 0001_schema.sql.
-- ===========================================================================

-- Keep updated_at accurate on every update.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Create a profile row when a new auth user signs up.
-- SECURITY DEFINER lets the trigger write to public.profiles for the new user
-- before that user has a session. search_path is locked to '' for safety.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, onboarding_completed)
  values (
    new.id,
    coalesce(nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''), ''),
    false
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- Attach the updated_at trigger to every table that has updated_at.
do $$
declare
  t text;
  tables text[] := array[
    'profiles',
    'syllabuses',
    'syllabus_subjects',
    'syllabus_chapters',
    'syllabus_topics',
    'academic_goals',
    'subjects',
    'topics',
    'goal_syllabus_topics',
    'study_plan_days',
    'study_plan_items',
    'study_tasks',
    'topic_mastery',
    'mock_tests',
    'mock_test_subject_scores',
    'revisions',
    'study_notes',
    'bookmarks',
    'mistake_book',
    'exam_dates',
    'study_journal'
  ];
begin
  foreach t in array tables loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format(
      'create trigger set_updated_at before update on public.%I for each row execute function public.set_updated_at()',
      t
    );
  end loop;
end
$$;

-- Helper: is the current request's user the owner of a row?
-- Used by future RPC functions; policies keep their own simple checks.
create or replace function public.owns_row(row_user_id uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select auth.uid() is not null and auth.uid() = row_user_id;
$$;
