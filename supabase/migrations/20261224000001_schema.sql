-- ===========================================================================
-- PrepTrack · 0001 · Schema
-- Run this file first, then 0002 (triggers), 0003 (RLS), 0004 (storage).
--
-- Design notes
--   * Every user-owned table has `user_id`, defaulting to auth.uid().
--   * Row Level Security is enabled in 0003; never rely on frontend filters.
--   * Completion has ONE source of truth:
--       - a study task is complete when study_tasks.is_completed = true
--       - a topic is complete when at least one linked study task is complete
--         (no stored is_completed flag on topics)
--       - a revision is complete when revisions.completed_at is set
--     Goal and subject progress are derived from those rows. Nothing is
--     stored twice, so progress cannot double-count.
--   * Study plans are proposals until approved:
--       ai_plan_generations -> study_plan_days -> study_plan_items (draft)
--     On approval, items are copied into study_tasks (source_plan_item_id
--     links them and prevents creating the same task twice).
-- ===========================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. profiles
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  education_level text check (
    education_level in ('school', 'higher_secondary', 'undergraduate', 'postgraduate', 'competitive_exam', 'other')
  ),
  academic_year text,
  target_exam text,
  target_exam_date date,
  subjects text[] not null default '{}',
  daily_study_hours numeric(4, 1) check (daily_study_hours is null or (daily_study_hours > 0 and daily_study_hours <= 24)),
  weekly_study_days smallint[] not null default '{1,2,3,4,5,6}'::smallint[] check (
    weekly_study_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  ),
  preferred_study_schedule text check (
    preferred_study_schedule in ('morning', 'afternoon', 'evening', 'night', 'flexible')
  ),
  preparation_level text check (preparation_level in ('beginner', 'intermediate', 'advanced')),
  -- Focus timer defaults (Phase 7)
  focus_minutes smallint not null default 25 check (focus_minutes between 1 and 180),
  short_break_minutes smallint not null default 5 check (short_break_minutes between 1 and 60),
  long_break_minutes smallint not null default 15 check (long_break_minutes between 1 and 120),
  -- Revision intervals in days (Phase 6)
  revision_intervals smallint[] not null default '{1,3,7,14,30}'::smallint[] check (
    coalesce(array_length(revision_intervals, 1), 0) between 1 and 8
  ),
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. syllabuses (draft/approved syllabus documents and extracted structure)
-- ---------------------------------------------------------------------------
create table if not exists public.syllabuses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  exam_name text,
  -- Private storage object path: {user_id}/{file_id}.pdf (bucket: syllabi)
  source_file_path text,
  source_file_name text,
  source_file_size integer check (source_file_size is null or source_file_size > 0),
  -- sha256 of the extracted text; used to detect duplicate uploads
  content_hash text,
  extraction_confidence numeric(4, 3) check (
    extraction_confidence is null or (extraction_confidence >= 0 and extraction_confidence <= 1)
  ),
  status text not null default 'draft' check (status in ('draft', 'approved', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists syllabuses_user_idx on public.syllabuses (user_id, created_at desc);
create index if not exists syllabuses_hash_idx on public.syllabuses (user_id, content_hash);
create index if not exists syllabuses_user_file_idx on public.syllabuses (user_id, source_file_path);

create table if not exists public.syllabus_subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  syllabus_id uuid not null references public.syllabuses (id) on delete cascade,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (syllabus_id, name)
);
create index if not exists syllabus_subjects_user_idx on public.syllabus_subjects (user_id);
create index if not exists syllabus_subjects_syllabus_idx on public.syllabus_subjects (syllabus_id, position);

create table if not exists public.syllabus_chapters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  syllabus_subject_id uuid not null references public.syllabus_subjects (id) on delete cascade,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (syllabus_subject_id, name)
);
create index if not exists syllabus_chapters_user_idx on public.syllabus_chapters (user_id);
create index if not exists syllabus_chapters_subject_idx on public.syllabus_chapters (syllabus_subject_id, position);

create table if not exists public.syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  syllabus_chapter_id uuid not null references public.syllabus_chapters (id) on delete cascade,
  name text not null,
  -- JSON array of strings, for example ["Basic concepts", "Word problems"]
  subtopics jsonb not null default '[]'::jsonb check (jsonb_typeof(subtopics) = 'array'),
  -- Original weightage/marks text from the syllabus, when present
  weightage text,
  importance smallint check (importance is null or importance between 1 and 5),
  difficulty smallint check (difficulty is null or difficulty between 1 and 5),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (syllabus_chapter_id, name)
);
create index if not exists syllabus_topics_user_idx on public.syllabus_topics (user_id);
create index if not exists syllabus_topics_chapter_idx on public.syllabus_topics (syllabus_chapter_id, position);

-- ---------------------------------------------------------------------------
-- 3. academic_goals (flexible deadlines; deadline/start_date drive duration)
-- ---------------------------------------------------------------------------
create table if not exists public.academic_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  description text,
  exam_name text,
  start_date date not null default current_date,
  -- NULL = no fixed deadline. Duration, elapsed and remaining time are computed.
  deadline date,
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  preparation_level text check (preparation_level in ('beginner', 'intermediate', 'advanced')),
  target_completion_percentage smallint not null default 100 check (
    target_completion_percentage between 1 and 100
  ),
  daily_study_hours numeric(4, 1) check (daily_study_hours is null or (daily_study_hours > 0 and daily_study_hours <= 24)),
  weekly_study_days smallint[] not null default '{1,2,3,4,5,6}'::smallint[] check (
    weekly_study_days <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]
  ),
  status text not null default 'active' check (status in ('active', 'paused', 'archived')),
  -- Deleting or replacing a syllabus keeps goals and study history.
  syllabus_id uuid references public.syllabuses (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deadline is null or deadline >= start_date)
);
create index if not exists academic_goals_user_idx on public.academic_goals (user_id, status);
create index if not exists academic_goals_deadline_idx on public.academic_goals (user_id, deadline);
create index if not exists academic_goals_syllabus_idx on public.academic_goals (syllabus_id);

-- ---------------------------------------------------------------------------
-- 4. subjects and topics (per goal)
-- ---------------------------------------------------------------------------
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null references public.academic_goals (id) on delete cascade,
  name text not null,
  color text,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (goal_id, name)
);
create index if not exists subjects_user_idx on public.subjects (user_id);
create index if not exists subjects_goal_idx on public.subjects (goal_id, position);

-- A topic is complete when at least one linked study task is completed.
-- Completion is derived; there is no is_completed column here.
create table if not exists public.topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null references public.academic_goals (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  -- Link back to the extracted syllabus topic, when the topic came from a PDF.
  syllabus_topic_id uuid references public.syllabus_topics (id) on delete set null,
  chapter_name text,
  name text not null,
  description text,
  difficulty smallint check (difficulty is null or difficulty between 1 and 5),
  importance smallint check (importance is null or importance between 1 and 5),
  estimated_hours numeric(5, 2) check (estimated_hours is null or estimated_hours > 0),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, name)
);
create index if not exists topics_user_idx on public.topics (user_id);
create index if not exists topics_goal_idx on public.topics (goal_id);
create index if not exists topics_subject_idx on public.topics (subject_id, position);
create index if not exists topics_syllabus_topic_idx on public.topics (syllabus_topic_id);
-- One goal cannot create the same syllabus topic twice.
create unique index if not exists topics_goal_syllabus_topic_uidx
  on public.topics (goal_id, syllabus_topic_id)
  where syllabus_topic_id is not null;

-- Which extracted syllabus topics the student selected for a goal.
create table if not exists public.goal_syllabus_topics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null references public.academic_goals (id) on delete cascade,
  syllabus_topic_id uuid not null references public.syllabus_topics (id) on delete cascade,
  selected boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (goal_id, syllabus_topic_id)
);
create index if not exists goal_syllabus_topics_goal_idx on public.goal_syllabus_topics (goal_id)
  where selected;
create index if not exists goal_syllabus_topics_topic_idx on public.goal_syllabus_topics (syllabus_topic_id);

-- ---------------------------------------------------------------------------
-- 5. Study planning: AI plan proposals (draft until approved)
-- ---------------------------------------------------------------------------
create table if not exists public.ai_plan_generations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid not null references public.academic_goals (id) on delete cascade,
  status text not null default 'proposed' check (status in ('proposed', 'approved', 'discarded', 'failed')),
  provider text,
  model text,
  -- Inputs used for this proposal (hours, days, topics, preferences)
  parameters jsonb not null default '{}'::jsonb,
  -- Feasibility result: required/available hours, feasible flag, reasons
  feasibility jsonb,
  summary text,
  total_estimated_minutes integer check (total_estimated_minutes is null or total_estimated_minutes >= 0),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create index if not exists ai_plan_generations_goal_idx on public.ai_plan_generations (goal_id, created_at desc);
create index if not exists ai_plan_generations_user_idx on public.ai_plan_generations (user_id, status);

create table if not exists public.study_plan_days (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  generation_id uuid not null references public.ai_plan_generations (id) on delete cascade,
  plan_date date not null,
  -- Locked days are preserved when the plan is regenerated.
  is_locked boolean not null default false,
  is_rest_day boolean not null default false,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (generation_id, plan_date)
);
create index if not exists study_plan_days_generation_idx on public.study_plan_days (generation_id, plan_date);
create index if not exists study_plan_days_user_idx on public.study_plan_days (user_id);

create table if not exists public.study_plan_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_day_id uuid not null references public.study_plan_days (id) on delete cascade,
  topic_id uuid references public.topics (id) on delete set null,
  subject_name text,
  chapter_name text,
  task_title text not null,
  task_type text not null default 'learn' check (
    task_type in ('learn', 'practice', 'revise', 'mock', 'buffer', 'other')
  ),
  estimated_minutes integer not null default 30 check (estimated_minutes between 1 and 1440),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists study_plan_items_day_idx on public.study_plan_items (plan_day_id, position);
create index if not exists study_plan_items_user_idx on public.study_plan_items (user_id);
create index if not exists study_plan_items_topic_idx on public.study_plan_items (topic_id);

-- ---------------------------------------------------------------------------
-- 6. study_tasks (real tasks: manual or approved from a plan)
-- ---------------------------------------------------------------------------
create table if not exists public.study_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  -- Set when the task was created by approving a proposed plan item.
  source_plan_item_id uuid references public.study_plan_items (id) on delete set null,
  title text not null,
  description text,
  scheduled_date date not null default current_date,
  estimated_minutes integer not null default 30 check (estimated_minutes between 1 and 1440),
  actual_minutes integer check (actual_minutes is null or actual_minutes between 0 and 1440),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  task_type text not null default 'learn' check (
    task_type in ('learn', 'practice', 'revise', 'mock', 'buffer', 'other')
  ),
  is_completed boolean not null default false,
  completed_at timestamptz,
  -- Locked tasks are kept when a plan is regenerated.
  is_locked boolean not null default false,
  -- Simple recurrence rule: 'daily', 'weekdays', 'weekly:1,3,5', 'monthly:15'.
  -- NULL = one-time task.
  recurrence_rule text,
  recurrence_parent_id uuid references public.study_tasks (id) on delete set null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Approving a plan twice must not duplicate tasks.
create unique index if not exists study_tasks_source_plan_item_uidx
  on public.study_tasks (source_plan_item_id)
  where source_plan_item_id is not null;
create index if not exists study_tasks_user_date_idx on public.study_tasks (user_id, scheduled_date);
create index if not exists study_tasks_user_completed_idx on public.study_tasks (user_id, is_completed, completed_at);
create index if not exists study_tasks_goal_idx on public.study_tasks (goal_id);
create index if not exists study_tasks_subject_idx on public.study_tasks (subject_id);
create index if not exists study_tasks_topic_idx on public.study_tasks (topic_id);
-- "Missed" is derived: is_completed = false AND scheduled_date < current_date.
create index if not exists study_tasks_missed_idx on public.study_tasks (user_id, scheduled_date)
  where is_completed = false;

-- ---------------------------------------------------------------------------
-- 7. topic_mastery (one row per topic; self-assessment + practice data)
-- ---------------------------------------------------------------------------
create table if not exists public.topic_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  status text not null default 'not_started' check (
    status in ('not_started', 'learning', 'moderate', 'strong', 'needs_revision')
  ),
  attempted_questions integer not null default 0 check (attempted_questions >= 0),
  correct_answers integer not null default 0 check (correct_answers >= 0),
  incorrect_answers integer not null default 0 check (incorrect_answers >= 0),
  -- Student's own rating: 1 = very weak ... 5 = very strong
  self_assessment smallint check (self_assessment is null or self_assessment between 1 and 5),
  last_studied_at timestamptz,
  last_revised_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id),
  check (correct_answers + incorrect_answers <= attempted_questions)
);
create index if not exists topic_mastery_user_idx on public.topic_mastery (user_id);
create index if not exists topic_mastery_topic_idx on public.topic_mastery (topic_id);
create index if not exists topic_mastery_status_idx on public.topic_mastery (user_id, status);

-- ---------------------------------------------------------------------------
-- 8. mock_tests and mock_test_subject_scores
-- ---------------------------------------------------------------------------
create table if not exists public.mock_tests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  name text not null,
  category text not null default 'custom' check (
    category in ('full_length', 'subject', 'section', 'topic', 'pyq', 'custom')
  ),
  subject_id uuid references public.subjects (id) on delete set null,
  subject_name text,
  test_date date not null default current_date,
  total_marks numeric(8, 2) not null check (total_marks > 0),
  obtained_marks numeric(8, 2) not null default 0 check (
    obtained_marks >= 0 and obtained_marks <= total_marks
  ),
  correct_answers integer not null default 0 check (correct_answers >= 0),
  incorrect_answers integer not null default 0 check (incorrect_answers >= 0),
  unattempted integer not null default 0 check (unattempted >= 0),
  time_taken_minutes integer check (time_taken_minutes is null or time_taken_minutes >= 0),
  rank integer check (rank is null or rank > 0),
  percentile numeric(5, 2) check (percentile is null or (percentile >= 0 and percentile <= 100)),
  source text,
  remarks text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mock_tests_user_date_idx on public.mock_tests (user_id, test_date desc);
create index if not exists mock_tests_goal_idx on public.mock_tests (goal_id);
create index if not exists mock_tests_category_idx on public.mock_tests (user_id, category);
create index if not exists mock_tests_subject_idx on public.mock_tests (subject_id);

create table if not exists public.mock_test_subject_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  mock_test_id uuid not null references public.mock_tests (id) on delete cascade,
  subject_id uuid references public.subjects (id) on delete set null,
  -- Snapshot of the subject name so old tests stay readable after deletes.
  subject_name text not null,
  total_marks numeric(8, 2) not null check (total_marks > 0),
  obtained_marks numeric(8, 2) not null default 0 check (
    obtained_marks >= 0 and obtained_marks <= total_marks
  ),
  correct_answers integer not null default 0 check (correct_answers >= 0),
  incorrect_answers integer not null default 0 check (incorrect_answers >= 0),
  unattempted integer not null default 0 check (unattempted >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (mock_test_id, subject_name)
);
create index if not exists mock_test_subject_scores_test_idx on public.mock_test_subject_scores (mock_test_id);
create index if not exists mock_test_subject_scores_user_idx on public.mock_test_subject_scores (user_id);

-- ---------------------------------------------------------------------------
-- 9. revisions (overdue = completed_at IS NULL AND scheduled_date < today)
-- ---------------------------------------------------------------------------
create table if not exists public.revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  topic_id uuid not null references public.topics (id) on delete cascade,
  scheduled_date date not null,
  interval_days integer check (interval_days is null or interval_days > 0),
  completed_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (topic_id, scheduled_date)
);
create index if not exists revisions_user_date_idx on public.revisions (user_id, scheduled_date);
create index if not exists revisions_topic_idx on public.revisions (topic_id);
create index if not exists revisions_due_idx on public.revisions (user_id, scheduled_date)
  where completed_at is null;

-- ---------------------------------------------------------------------------
-- 10. focus_sessions (completed focus blocks only; breaks are not saved)
-- ---------------------------------------------------------------------------
create table if not exists public.focus_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  started_at timestamptz not null,
  ended_at timestamptz not null,
  planned_minutes integer not null check (planned_minutes between 1 and 240),
  actual_minutes integer not null check (actual_minutes between 0 and 240),
  created_at timestamptz not null default now(),
  check (ended_at >= started_at)
);
create index if not exists focus_sessions_user_started_idx on public.focus_sessions (user_id, started_at desc);
create index if not exists focus_sessions_goal_idx on public.focus_sessions (goal_id);

-- ---------------------------------------------------------------------------
-- 11. Productivity: notes, bookmarks, mistake book, exam dates, journal
-- ---------------------------------------------------------------------------
create table if not exists public.study_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null,
  content text not null default '',
  tags text[] not null default '{}',
  is_pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists study_notes_user_updated_idx on public.study_notes (user_id, updated_at desc);
create index if not exists study_notes_goal_idx on public.study_notes (goal_id);
create index if not exists study_notes_topic_idx on public.study_notes (topic_id);

create table if not exists public.bookmarks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  title text not null,
  url text not null check (url ~* '^https?://'),
  description text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bookmarks_user_idx on public.bookmarks (user_id, created_at desc);
create index if not exists bookmarks_goal_idx on public.bookmarks (goal_id);

create table if not exists public.mistake_book (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  subject_id uuid references public.subjects (id) on delete set null,
  topic_id uuid references public.topics (id) on delete set null,
  question text not null,
  mistake_category text not null default 'concept' check (
    mistake_category in ('concept', 'calculation', 'silly', 'memory', 'time_pressure', 'other')
  ),
  correct_explanation text,
  source text,
  is_resolved boolean not null default false,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists mistake_book_user_idx on public.mistake_book (user_id, is_resolved, created_at desc);
create index if not exists mistake_book_topic_idx on public.mistake_book (topic_id);
create index if not exists mistake_book_subject_idx on public.mistake_book (subject_id);

create table if not exists public.exam_dates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  goal_id uuid references public.academic_goals (id) on delete set null,
  title text not null,
  exam_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists exam_dates_user_date_idx on public.exam_dates (user_id, exam_date);

create table if not exists public.study_journal (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  entry_date date not null default current_date,
  studied text,
  understood text,
  struggled text,
  improve_tomorrow text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, entry_date)
);
create index if not exists study_journal_user_date_idx on public.study_journal (user_id, entry_date desc);

-- ---------------------------------------------------------------------------
-- Documentation comments
-- ---------------------------------------------------------------------------
comment on column public.topics.syllabus_topic_id is
  'Extracted syllabus topic this goal topic came from. ON DELETE SET NULL keeps the topic and its study history.';
comment on column public.academic_goals.syllabus_id is
  'Current syllabus for this goal. Deleting a syllabus sets this to NULL and keeps all tasks and history.';
comment on column public.study_tasks.source_plan_item_id is
  'Proposed plan item that created this task on approval. Unique, so approval cannot duplicate tasks.';
comment on column public.study_plan_days.is_locked is
  'Locked days are carried over unchanged when a plan is regenerated.';
comment on column public.revisions.completed_at is
  'NULL = still due. Overdue when completed_at IS NULL AND scheduled_date < current_date.';
