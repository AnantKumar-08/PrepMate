-- ===========================================================================
-- PrepTrack · 0005 · Planner recurrence fields
-- Run after 0004_storage.sql.
--
-- study_tasks already has recurrence_rule and recurrence_parent_id.
-- This adds recurrence_until (last date of a repeating series, inclusive) and
-- a format check for recurrence_rule so bad rules cannot be stored.
--
-- Rule format: 'daily', 'weekdays', 'weekly:1,3,5', 'monthly:15'
-- (1 = Monday ... 7 = Sunday for weekly; 1-31 for monthly).
-- ===========================================================================

alter table public.study_tasks
  add column if not exists recurrence_until date;

alter table public.study_tasks
  drop constraint if exists study_tasks_recurrence_rule_format;

alter table public.study_tasks
  add constraint study_tasks_recurrence_rule_format
  check (
    recurrence_rule is null
    or recurrence_rule ~ '^(daily|weekdays|weekly:[1-7](,[1-7])*|monthly:([1-9]|[12][0-9]|3[01]))$'
  );

alter table public.study_tasks
  drop constraint if exists study_tasks_recurrence_until_rule;

alter table public.study_tasks
  add constraint study_tasks_recurrence_until_rule
  check (recurrence_until is null or recurrence_rule is not null);

create index if not exists study_tasks_recurrence_parent_idx
  on public.study_tasks (recurrence_parent_id)
  where recurrence_parent_id is not null;

comment on column public.study_tasks.recurrence_until is
  'Last date of a repeating series (inclusive). NULL for one-time tasks and child occurrences. Pending child occurrences are removed when the series rule changes.';
