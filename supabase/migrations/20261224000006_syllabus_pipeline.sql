-- ===========================================================================
-- PrepTrack · 0006 · Syllabus PDF pipeline
-- Run after 0005_planner_recurrence.sql.
--
-- Adds the columns the Phase 4 pipeline needs:
--   * syllabuses: goal link, extracted text, page count, AI details, notes
--   * syllabus_topics: uncertain flag (from AI) and the review selection
-- RLS already covers both tables (owner_all in 0003).
-- ===========================================================================

alter table public.syllabuses
  add column if not exists goal_id uuid references public.academic_goals (id) on delete set null,
  add column if not exists extracted_text text,
  add column if not exists page_count integer check (page_count is null or page_count > 0),
  add column if not exists ai_provider text,
  add column if not exists ai_model text,
  add column if not exists analyzed_at timestamptz,
  add column if not exists analysis_notes jsonb not null default '[]'::jsonb check (
    jsonb_typeof(analysis_notes) = 'array'
  );

create index if not exists syllabuses_goal_idx on public.syllabuses (goal_id);

alter table public.syllabus_topics
  add column if not exists is_uncertain boolean not null default false,
  add column if not exists is_selected boolean not null default true;

comment on column public.syllabuses.goal_id is
  'Goal the student picked for this syllabus. On approval academic_goals.syllabus_id is set too.';
comment on column public.syllabuses.extracted_text is
  'Plain text extracted from the PDF on the server. Sent to the AI provider only after the student confirms.';
comment on column public.syllabuses.content_hash is
  'SHA-256 of the normalized extracted text. Used to detect duplicate uploads.';
comment on column public.syllabuses.analysis_notes is
  'JSON array of notes from the AI analysis: ambiguous text, removed duplicates, truncation warnings.';
comment on column public.syllabus_topics.is_uncertain is
  'The AI was not sure about this item. The student should check it during review.';
comment on column public.syllabus_topics.is_selected is
  'Student choice from the review checklist. Copied to goal_syllabus_topics when saved with a goal.';
