# PrepTrack — Setup and Testing Guide

PrepTrack is a Next.js App Router app (JavaScript only) with Supabase for
authentication, database and private file storage. Syllabus PDF analysis and AI
study-plan generation with an AI provider are part of this build. So are
Analytics and the AI Study Assistant.

This guide covers **Phase 1 (foundation, UI kit, Supabase clients, route
middleware)**, **Phase 2 (SQL migrations, RLS, auth pages, profile)**,
**Phase 3 (goals, subjects and topics, daily planner, progress)**,
**Phase 4 (syllabus PDF pipeline, AI analysis, review checklist, approval)**,
**Phase 5 (AI study-plan generation, feasibility check, proposal review,
explicit approval)**, **Phase 6 (topic mastery, mock tests, revision center,
mistake book)**, **Phase 7 (Focus Mode, Notes & Bookmarks)** and
**Phase 8 (Analytics and AI Study Assistant)**.

Phases 9 to 13 are planned and not built yet. They add a shared free-resource
library, a focus study page with a topic chatbot, and catalog tools. The plan
is at the end of the phase sections.

All commands are written for **PowerShell on Windows**. They also work as-is on
macOS or Linux.

---

## 1. What works in this build

| Area | Status |
| --- | --- |
| Landing page, 404 page | Working |
| Sign up, sign in, sign out | Working (needs Supabase) |
| Forgot password, reset password | Working (needs Supabase) |
| Onboarding profile, Settings profile | Working (needs Supabase) |
| Route protection (`proxy.js`) | Working |
| Database schema, triggers, RLS, storage policies | SQL written; run it in Supabase |
| Dashboard (real stats, today's tasks, active goal progress) | Working (needs Supabase) |
| Goals: create, edit, pause, resume, archive, delete, flexible deadlines | Working (needs Supabase) |
| Goal details: progress, timeline, subjects and topics manager | Working (needs Supabase) |
| Subjects & Topics overview | Working (needs Supabase) |
| Daily Planner: day, week, month, list; task CRUD, recurring tasks, missed-task suggestions, drag and drop | Working (needs Supabase) |
| Syllabus Manager: PDF upload and validation, private storage, text extraction, AI analysis, review checklist, duplicate detection, approval | Working (needs Supabase; AI analysis needs an AI key, see section 10) |
| AI study plan: live feasibility check, AI goal creation from a syllabus, day-wise proposal, edit/move/lock/exclude topics, regenerate day or plan, explicit approval before saving | Working (needs Supabase; generation needs an AI key, see section 10) |
| Topic mastery, Mock Tests, Revision Center, Mistake Book | Working (needs Supabase) |
| Focus Mode: Pomodoro timer with focus/break modes, linked sessions, session history and totals | Working (needs Supabase) |
| Notes & Bookmarks: notes with pin, tags and links; saved links; search | Working (needs Supabase) |
| Analytics: study time, task completion, active days, streaks, mock test trends, mastery, mistakes and goal progress | Working (needs Supabase) |
| AI Study Assistant: chat about your own data, saved in the browser | Working (needs Supabase and an AI key, see section 10) |

---

## 2. Requirements

- Node.js 20 or newer (tested with Node 24) and npm 10 or newer
- A free Supabase project: <https://supabase.com>
- Web browser

---

## 3. Install dependencies

```powershell
npm install
```

Installed packages:

- `next`, `react`, `react-dom` — Next.js 16 App Router
- `@supabase/supabase-js`, `@supabase/ssr` — database, auth and cookie sessions
- `tailwindcss`, `@tailwindcss/postcss`, `postcss` — styling
- `zod` — input validation
- `date-fns`, `lucide-react` — dates and icons
- `pdfjs-dist` — server-side PDF text extraction (Phase 4)
- `recharts` — charts on the Analytics page (Phase 8)
- `server-only` — prevents server modules from being bundled into the browser

The AI provider layer calls each provider's REST API with `fetch`, so no
provider SDK package is needed. Phase 5 adds no new packages: the study-plan
builder reuses `zod`, `date-fns`, `lucide-react` and the existing provider
layer. `gsap` and `motion` are not installed; the app uses CSS transitions
and keyframes for animation.

---

## 4. Supabase setup

### 4.1 Create the project

1. Sign in at <https://supabase.com/dashboard>.
2. Click **New project**. Pick a name, a database password and a region near you.
3. Wait for provisioning to finish.

### 4.2 Find the values

| Value | Where to find it |
| --- | --- |
| Project URL | **Project Settings → Data API → Project URL** (looks like `https://abcdefgh.supabase.co`) |
| Publishable key | **Project Settings → API Keys → Publishable key** (or the legacy **anon** key under the same page) |

Do **not** use the `service_role` / secret key in the app. Never put it in a
`NEXT_PUBLIC_` variable.

### 4.3 Create `.env.local`

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Fill in these values:

```dotenv
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_publishable_or_anon_key
```

Notes:

- The publishable key goes in `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The code also
  reads `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` if the first one is empty.
- These two values are visible in the browser. That is normal. Row Level
  Security protects the data.
- `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` stay empty for now (section 10).
- Restart the dev server after changing `.env.local`.

### 4.4 Run the SQL migrations

Run the files in `supabase/migrations/` **in this order**:

1. `20261224000001_schema.sql` — tables, constraints, indexes
2. `20261224000002_functions_triggers.sql` — `updated_at` trigger, profile creation trigger
3. `20261224000003_rls.sql` — Row Level Security on every user-owned table
4. `20261224000004_storage.sql` — private `syllabi` bucket and storage policies
5. `20261224000005_planner_recurrence.sql` — `recurrence_until` column, repeat rule format check, repeat index
6. `20261224000006_syllabus_pipeline.sql` — syllabus goal link, extracted text, page count, AI details, analysis notes, topic flags (`is_uncertain`, `is_selected`)

If you already ran files 1–5, run only file 6 now.

Phase 5 needs **no new migration**. The study-plan tables
(`ai_plan_generations`, `study_plan_days`, `study_plan_items`) and the plan
columns on `study_tasks` are already in file 1, and their RLS policies are in
file 3.

**Option A — SQL Editor (no tools to install)**

1. Open your project → **SQL Editor** → **New query**.
2. Open file 1 from the repository, paste the whole file, click **Run**.
3. Repeat for files 2, 3, 4, 5 and 6, one at a time.
4. Each run should end with "Success".

**Option B — Supabase CLI**

```powershell
npx supabase login
npx supabase link --project-ref your-project-ref
npx supabase db push
```

`db push` applies every file in `supabase/migrations/` in filename order.

### 4.5 Verify RLS

Run this in **SQL Editor**:

```sql
-- Every table must show rowsecurity = true
select tablename, rowsecurity
from pg_tables
where schemaname = 'public'
order by tablename;

-- Every table should have its owner policy
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
order by tablename, policyname;
```

Expected:

- 23 tables, all with `rowsecurity = true`.
- `profiles` has four policies (`profiles_select_own`, `profiles_insert_own`,
  `profiles_update_own`, `profiles_delete_own`).
- Every other table has `owner_all`.

### 4.6 Verify the storage bucket

1. Open **Storage**. You should see a bucket named `syllabi`.
2. Open it. **Public bucket** must be **off** (it is private).
3. Under **Policies** (or **Configuration → Policies**) you should see:
   `syllabi_select_own`, `syllabi_insert_own`, `syllabi_update_own`,
   `syllabi_delete_own`.
4. File size limit is 15 MB and only `application/pdf` is allowed.

Files must be stored at `syllabi/{user_id}/{file_id}.pdf`. The policies only
allow a signed-in user to read or write files in their own folder. There is no
public URL.

### 4.7 Auth URL settings

Open **Authentication → URL Configuration**:

| Setting | Local value |
| --- | --- |
| Site URL | `http://localhost:3000` |
| Redirect URLs | `http://localhost:3000/auth/callback` and `http://localhost:3000/**` |

Before deploying, add your production URL and
`https://your-domain/auth/callback` to both fields.

Email confirmation:

- By default Supabase asks new users to confirm their email. After sign-up the
  app shows "Check your email". The link goes through `/auth/callback` and then
  to `/onboarding`.
- For quick local testing you may turn it off in **Authentication → Sign In /
  Providers → Email → Confirm email**. Sign-up then goes straight to
  `/onboarding`.
- Password reset emails go through `/auth/callback?next=/auth/reset-password`.

---

## 5. Run the app

```powershell
npm run dev
```

Open <http://localhost:3000>.

Production check:

```powershell
npm run build
npm start
```

---

## 6. Test checklist

### 6.1 Account flow

1. Open `/auth/signup`. Create an account.
2. With email confirmation on: open the email link, or with it off: you go
   straight to `/onboarding`.
3. In **Table Editor → profiles**, confirm a row exists with your `full_name`.
4. On `/onboarding`, fill the form and click **Save and continue**. You should
   land on `/dashboard` and see "Welcome, <first name>".
5. Open **Settings**, change a value and click **Save changes**. A toast confirms
   the save and the value stays after a reload.
6. Click **Sign out** (bottom of the sidebar). You should land on `/auth/login`.
7. Open `/auth/login`, sign in. You should return to `/dashboard`.
8. Try a wrong password. The form shows "Email or password is incorrect."

### 6.2 Route protection

While signed out, open each of these URLs. All must send you to
`/auth/login` (with `?next=` for deep links):

`/dashboard`, `/goals`, `/goals/anything`, `/planner`, `/planner/plan`,
`/planner/plan/anything`, `/syllabus`, `/subjects`, `/tests`, `/revision`,
`/focus`, `/mistakes`, `/notes`, `/analytics`, `/assistant`, `/settings`,
`/onboarding`.

While signed in, open `/auth/login` or `/auth/signup`. You should be sent to
`/dashboard`.

Quick check from PowerShell (signed out):

```powershell
curl.exe -s -o NUL -w "%{http_code} %{redirect_url}`n" http://localhost:3000/dashboard
# expect: 307 http://localhost:3000/auth/login
```

### 6.3 Password recovery

1. Sign out. Open `/auth/forgot-password`.
2. Enter your email and submit. The page says "Check your email".
3. Open the reset link from the email **in the same browser**.
4. You should land on `/auth/reset-password`. Choose a new password.
5. You are signed in and sent to `/dashboard`. Sign out and sign in with the new
   password.

Opening a used or expired link shows "This reset link is invalid or expired".

### 6.4 RLS check (two users)

This proves user data is isolated at the database level, not in the UI.

1. Create two accounts (A and B). Sign in as A and finish onboarding.
2. In **SQL Editor**, find the two user ids:

   ```sql
   select id, email from auth.users order by created_at;
   ```

3. In **SQL Editor**, simulate user A and count profile rows:

   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claims',
     '{"sub":"<USER_A_UUID>","role":"authenticated"}', true);
   select count(*) from public.profiles;   -- expect 1 (A only)
   select count(*) from public.academic_goals; -- expect 0 (A has no goals yet)
   rollback;
   ```

4. Try to insert a row for another user (must fail with an RLS error):

   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claims',
     '{"sub":"<USER_A_UUID>","role":"authenticated"}', true);
   insert into public.academic_goals (user_id, title)
   values ('<USER_B_UUID>', 'Forged goal');
   rollback;
   ```

The insert must fail with: `new row violates row-level security policy for table "academic_goals"`.

5. Sign in as A and create a goal, a subject, a topic and a task. Then
   simulate user B:

   ```sql
   begin;
   set local role authenticated;
   select set_config('request.jwt.claims',
     '{"sub":"<USER_B_UUID>","role":"authenticated"}', true);
   select count(*) from public.academic_goals; -- expect 0 (B sees only B's goals)
   select count(*) from public.study_tasks;    -- expect 0 (B sees only B's tasks)
   update public.academic_goals set title = 'Hijacked' where user_id = '<USER_A_UUID>'; -- expect UPDATE 0
   delete from public.study_tasks where user_id = '<USER_A_UUID>';                     -- expect DELETE 0
   insert into public.study_tasks (user_id, title) values ('<USER_A_UUID>', 'Forged'); -- must fail with RLS error
   rollback;
   ```

### 6.5 Goals, subjects and topics (Phase 3)

1. Open **My Goals** and click **New goal**. Try each duration type: days,
   weeks, months, years, custom end date and no fixed deadline. The preview
   under Deadline shows the computed end date and total days.
2. Create a goal with two subjects (pick them from your profile subjects or
   type them). You land on the goal page.
3. Check the timeline: start date, deadline, total duration, elapsed time,
   remaining time and days remaining.
4. Add a topic inside a subject (name, chapter, difficulty, importance,
   estimated hours). Add a second topic. Edit one, then delete one and confirm.
5. Open **Subjects & Topics**. Your goal and its subjects appear with real
   counts. Use the goal filter.
6. On the goal page, try **Edit**, **Pause**, **Resume**, **Archive**,
   **Restore**. Paused and archived goals show in their tabs on **My Goals**.
7. Try each flexible deadline type in **Edit** and check that the timeline
   values change. A goal dated before today shows as overdue.

### 6.6 Daily planner and tasks (Phase 3)

1. Open **Daily Planner**. Switch between Day, Week, Month and List views.
   Use the arrows, the date label and Today.
2. Click **New task**. Create a task linked to your goal, subject and topic
   with a date, duration, priority and type. It appears on that day.
3. Complete the task with the checkbox. Open the goal page: progress goes up.
   Reopen the task: progress goes down again.
4. Edit a task: change title, notes, priority, duration, actual minutes or
   date. Use Duplicate and Delete.
5. Drag a pending task from one day to another in Week or Month view. Its date
   changes. Completed tasks cannot be dragged.
6. Create a repeating task with Daily or Weekly and a Repeat until date. The
   occurrences appear on the matching dates. Edit the repeating parent and
   shorten the repeat period: pending occurrences are replaced and completed
   ones stay.
7. Missed tasks: change a pending task's date to yesterday. It appears in the
   **Missed tasks** panel with a missed badge. Try **Move to today**,
   **Move to tomorrow** and **Suggest new dates**. The suggestion fills days up
   to your profile daily study hours and weekly study days, counts tasks
   already planned on those days, and shows a preview before you click
   **Apply**.
8. Open **Dashboard**. Today's tasks, pending and completed counts and active
   goal progress must match your real records.
9. Progress formula check: with two topics and one completed linked task on
   one topic, goal progress is 50%. Add a second completed task on the same
   topic: progress stays 50%. Delete all topics of the goal: progress switches
   to completed tasks divided by total tasks.

### 6.7 Syllabus PDF pipeline (Phase 4)

Use a text-based PDF (a syllabus exported from a website or Word, not a scan).
To test the rejection paths, also prepare a non-PDF file renamed to `.pdf`, an
image-only PDF (scan) and a damaged file.

1. Open **Syllabus Manager** and click **Upload PDF**. Pick the text-based PDF.
   The server checks extension, MIME type, `%PDF-` signature, size (15 MB) and
   empty files, extracts the text with pdfjs-dist and opens the review screen.
   In **Storage → syllabi** the file sits at `<your-user-id>/<file-id>.pdf`.
2. Check the badges: Draft, file name, size and pages. Click **Preview PDF**. A
   short-lived signed link opens the PDF in a new tab. Signed out, the same URL
   must return 401. Another user must get 404.
3. Invalid files:
   - Rename `notes.txt` to `notes.pdf` and upload it. You must see "This file is
     not a real PDF. It has no PDF signature...".
   - Upload a `.png` or `.docx` file. You must see "Only PDF files are allowed".
   - Upload an empty file. You must see "The file is empty".
   - Upload a PDF larger than 15 MB. You must see the 15 MB message.
   - Upload a scanned (image-only) PDF. You must see the OCR message. No
     syllabus row and no stored file are created. Use **New blank checklist**
     to add topics by hand instead.
   - Upload a damaged PDF. You must see "This PDF could not be read...".
4. AI analysis (needs section 10 configured): on the draft screen, tick the
   consent box, then click **Analyze with AI**. Consent is required every time.
   Without a key the panel shows setup steps instead of an analyze button. The
   checklist fills with subjects, chapters and topics. Uncertain items show a
   **Check** badge. Notes from the analysis appear in an amber box.
5. Review checklist: expand and collapse subjects and chapters. Tick and untick
   single topics, chapters, subjects and all topics. Use the search box. Edit a
   subject, chapter or topic (name, subtopics, weightage, importance,
   difficulty). Add a missing subject, chapter or topic. Delete unwanted items
   (a confirm dialog appears). Reorder subjects, chapters and topics with the
   arrow buttons. The selected count, total count and percentage update as you
   go.
6. Approval: choose a goal in **Link to a goal**, untick at least one topic and
   click **Approve and save syllabus**. Check:
   - In **Table Editor → syllabuses**, status is `approved`, and
     `extracted_text`, `content_hash`, `ai_provider`, `ai_model` and
     `analysis_notes` are set.
   - In **goal_syllabus_topics**, one row exists for each selected topic.
   - Open the goal: it now has the selected syllabus topics as real topics
     (with chapter name, difficulty and importance). Unticked topics are not
     added. The goal header shows a Syllabus link back to this checklist.
   - Rename a goal topic and add a task to it. Re-open the syllabus, untick that
     topic and save. The goal topic with the task stays. A deselected topic
     with no tasks is removed from the goal.
7. Duplicate detection: upload the same PDF again. A dialog shows the existing
   syllabus and asks **Use existing syllabus** (opens it), **Replace existing**
   (keeps the same row, clears the old checklist, resets it to Draft and
   replaces the file) or **Skip this file**. After a replace, tasks and goal
   topics are still there.
8. Delete the syllabus from its review screen. The row and the private PDF file
   are removed. The goal, its topics, tasks and completed study history stay.
   `academic_goals.syllabus_id` and `topics.syllabus_topic_id` become NULL.
9. Two-user check: as user B, `/syllabus/<user A syllabus id>` returns 404 and
   `/api/syllabus/<user A id>/file` returns 404. User B does not see A's
   syllabuses. In SQL Editor you can repeat the step 5 probe from section 6.4
   with `syllabuses`, `syllabus_topics` and `goal_syllabus_topics`.

### 6.8 AI study plan (Phase 5)

Phase 5 needs no new SQL file. The tables are in migrations 0001 and 0003.

1. Entry points: **My Goals → Plan with AI**, the **Study plan** card on a goal
   page, **AI study plan** in the Daily Planner header, and `/planner/plan`.
   With a goal that has topics, click **Build study plan** to open the builder.
2. AI goal creation (Mode 2): on **My Goals**, click **Plan with AI**. Pick an
   approved syllabus with selected topics, fill the goal basics and continue.
   The goal is saved with those topics and the builder opens. Manual
   **New goal** still works as before. With no approved syllabus, the modal
   explains what to do first.
3. Feasibility check (runs before any AI call): change start date, target
   deadline, daily hours, study days, holidays, level, intensity and revision
   or mock toggles. The **Feasibility check** panel updates at once with topics
   included, required and available study time, study days needed and
   available, daily capacity and estimated finish.
4. Tight deadline: set a target that is too close. The panel shows an amber
   "Needs changes" box with the needed time, available time, the gap and the
   reason. **Generate proposal** is disabled. Adjustments appear: extend the
   deadline, use more daily hours, prioritize high-importance topics, use an
   intensive schedule. Each button changes the inputs and the numbers update
   again. No AI request is sent while the plan does not fit.
5. Other blocked cases: clear the target date to see the estimated finish date;
   pick study days that do not occur before the target to see "no study days";
   untick every topic to see "No topics are included"; pick 81 or more topics
   to see "Too many topics". Excluded topics stay in the goal and are not
   counted.
6. Consent: with a fitting plan and an AI key, **Generate proposal** stays
   disabled until the consent box is ticked. The API also rejects a request
   without `consent: true`.
7. Proposal preview: click **Generate proposal**. You land on
   `/planner/plan/<id>` with a "Proposed — not saved yet" badge. Check the
   summary, each day and date, task type badge, title, topic path, minutes,
   priority, the **Revision schedule** card and mock tests. Open **Table
   Editor → study_tasks**: no new rows exist yet. `ai_plan_generations` has a
   row with status `proposed`; `study_plan_days` and `study_plan_items` hold
   the draft.
8. Editing: use the pencil to edit an item; use the calendar icon (or the Day
   list in the edit dialog) to move an item to another unlocked day; delete an
   item with the confirm dialog; use **Add item**, **Add break**, **Add
   revision** and **Add mock test** on any unlocked day. A day over your daily
   capacity shows an **Over capacity** badge and a warning.
9. Lock days: click **Lock day**. The day shows a Locked badge, its items lose
   their edit buttons and the add buttons disappear. **Exclude** is disabled
   for topics that have sessions on a locked day. **Unlock day** restores
   editing.
10. Regenerate one day: on an unlocked day, click **Regenerate day**, tick
    consent and confirm. Only that day's items are replaced. A locked day has
    no Regenerate button, and a direct API call for a locked day returns 409
    `day_locked`.
11. Regenerate the whole plan: lock one day, then click **Regenerate plan**,
    tick consent and confirm. A new draft opens. The locked day keeps its
    items exactly; the other days are new; the old draft is gone. If every day
    is locked, the request is refused with `all_days_locked`.
12. Exclude a topic: click **Exclude** in **Topics in this plan**. Its items
    are removed from the draft, it moves to **Left out of this plan**, and it
    stays in your goal. A later regeneration of this plan keeps it excluded.
13. Approval: click **Approve and save**. The dialog shows task and day
    counts, the total planned time, a replace/keep choice when earlier pending
    plan tasks exist, a goal deadline checkbox when the target differs from the
    goal deadline, and a warning for any included topic with no learning or
    practice session. **Cancel** changes nothing. Confirm, then check:
    - `study_tasks` now has one task per plan item for this goal, with
      `scheduled_date` and `source_plan_item_id` set, `is_completed = false`
      and `is_locked = false`.
    - `ai_plan_generations.status` is `approved` and `approved_at` is set.
    - The Daily Planner shows the tasks on their dates; the goal page lists the
      plan under **Study plan → Approved plans**; the proposal page is now
      read-only with an approved banner.
14. Preservation check: approve a plan, complete one of its tasks and lock a
    second task in the planner. Build and approve another plan. Mark the
    remaining pending plan task as replaceable by choosing **Replace earlier
    plan tasks**. The completed task and the locked task must still exist.
    With **Keep earlier plan tasks and add these too**, both sets stay. The
    goal deadline changes only when its checkbox is ticked.
15. Discard a draft: open a draft and click **Discard draft**, then confirm.
    The draft and its days and items are deleted, you land on the goal, and
    planner tasks are unchanged.
16. Two-user check: as user B, open `/planner/plan/<user A proposal id>` and
    expect 404. Calling `/api/plan/generate` with A's `goal_id` or
    `/api/plan/regenerate-day` with A's `generation_id` must fail with 404 or
    "not found" rather than touch A's data. In SQL Editor, repeat the section
    6.4 probe with `ai_plan_generations`, `study_plan_days` and
    `study_plan_items`: B sees 0 rows and forged inserts fail with an RLS
    error.
17. Signed out: `/planner/plan` and `/planner/plan/<id>` redirect to
    `/auth/login`. `POST /api/plan/generate` and
    `POST /api/plan/regenerate-day` return 401 JSON.

### 6.9 Focus Mode (Phase 7)

Phase 7 needs no new SQL file. The tables are in migrations 0001 and 0003.

1. Open **Focus Mode**. The timer starts at a 25 minute focus block. Change
   **Focus length (minutes)** to 1 for a quick test. Pick a goal, subject and
   topic in **Link this session**.
2. Click **Start**. The timer counts down and the button changes to **Pause**.
   Pause and resume it. **Reset** returns to the full length of the current
   mode.
3. Let the focus block finish. A toast says **Focus session saved.** The mode
   changes to **Short break**. **Session history** shows the new row with the
   duration, date and the linked goal, subject and topic. **Sessions**,
   **Total time** and **Today** update. In **Table Editor → focus_sessions**,
   one row exists with `started_at`, `ended_at`, `planned_minutes` and
   `actual_minutes` set.
4. Break modes are not saved. Finish a short break or use **Skip break**: no
   row is added and the timer returns to Focus. A long break follows every
   fourth saved focus block.
5. Delete a session with the bin icon and confirm. The row disappears from the
   history and the totals go down.

### 6.10 Notes & Bookmarks (Phase 7)

1. Open **Notes & Bookmarks**. With no data, the page shows an empty state
   with **Write first note** and **Save first bookmark**.
2. Click **New note**. Enter a title, content, optional goal, subject, topic
   and comma-separated tags. Save. The note appears with its tags, subject,
   topic and updated date. The **Notes** count goes up.
3. Pin the note with the pin icon. It shows a **Pinned** badge and moves to the
   top. Unpin it.
4. Edit the note. The title, content, tags and links change. **Table Editor →
   study_notes** shows the new `updated_at`.
5. Switch to the **Bookmarks** tab and click **New bookmark**. Enter a link
   that does not start with `http://` or `https://`: the form shows a validation
   error and nothing is saved. Fix the link and save. The bookmark appears with
   its description, tags and links. The title opens the link in a new tab.
6. Use the search box on each tab. Search matches titles, content, links and
   tags. With no match, the page shows a clear-search message.
7. Edit a bookmark, then delete the bookmark and the note with the confirm
   dialogs. Counts and the empty state update. **Table Editor → bookmarks**
   and **study_notes** have no rows left.

### 6.11 Analytics (Phase 8)

Phase 8 needs no new SQL file and no new environment variable.

1. Open **Analytics**. The range starts at **30 days**. The page shows four
   stat cards: Study time, Tasks completed, Active days and Average mock score.
2. With no saved tasks, focus sessions or mock tests, the page shows the
   "No analytics yet" empty state with links to the planner, focus timer and
   mock tests. Goal progress still shows real goals from your topics and tasks.
3. Complete a task for today and record a mock test. Reload **Analytics**.
   Study time counts focus minutes from the Focus timer. Tasks completed counts
   the completed tasks in the range and shows the completion rate. Active days
   counts days with a focus session or a completed task, and shows the current
   and longest streak. Average mock score shows score % and accuracy %.
4. Charts: **Study time by day** (focus minutes), **Task completion by subject**
   (completed and pending), **Mock test scores over time** (score % and
   accuracy %), **Topic mastery** (topic count per level) and **Open mistakes
   by category** (all dates). Charts are empty until real records exist.
5. Switch between **7 days**, **30 days**, **90 days** and **All time**. The
   stat cards, chart descriptions and dates update without a reload.
6. **Goal progress** lists each non-archived goal with a progress bar and the
   same formula as the dashboard.

### 6.12 AI Study Assistant (Phase 8)

Phase 8 needs no new SQL file. Chat history is stored in the browser only
(`localStorage`), not in the database.

1. Without an AI key, open **AI Study Assistant**. The page shows "AI provider
   is not configured" with the missing variable names and setup section, and
   the **What the assistant can see** card still shows your real counts.
2. With an AI key (section 10), open **AI Study Assistant**. The header shows
   the provider and model. The **What the assistant can see** card lists real
   counts: goals, subjects, topics, tasks today, pending tasks, overdue tasks,
   focus time last 7 days, mock tests, open mistakes and revisions due.
3. Click a suggested question or type your own and press **Enter** (or click
   **Send**). A reply uses your real saved data. Check that the numbers and
   names in the reply match the summary card and your pages.
4. Ask a follow-up question. The last messages are sent with the new question,
   so the reply can refer to the earlier answer.
5. Reload the page. The chat is still there because it is saved in this
   browser. Click **Clear chat** to remove it.
6. Error paths: empty messages are blocked. A provider timeout or error shows
   a clear message and puts your question back in the box. A direct signed-out
   `POST /api/assistant/chat` returns 401. A signed-in request with an empty
   message returns 400.
7. Privacy: the request sends a compact summary of your records and the recent
   chat only. No email, name or account id is sent. The assistant does not
   write or change any record.

---

## 7. Progress calculation

One shared helper, `lib/progress.js`, calculates all progress. No progress is
stored twice.

1. **Topic completion.** A topic is complete when at least one study task
   linked to it (`study_tasks.topic_id = topics.id`) is complete. Topics have
   no stored completion flag. Reopening every linked task makes the topic
   pending again.
2. **Goal progress with topics.** When a goal has one or more topics:
   `progress = round(completed topics / total topics × 100)`.
   A topic counts once, even when several linked tasks are completed. Tasks
   linked to a topic are not counted again in the task total.
3. **Goal progress without topics.** When a goal has no topics:
   `progress = round(completed tasks / total tasks × 100)`.
4. **Empty goal.** With no topics and no tasks, progress is 0%.
5. **Subject progress.** The same formula, limited to the subject's topics
   and the tasks linked to that subject or its topics.

Example: a goal has 4 topics and 10 tasks. Three topics each have a completed
linked task (one of them has three completed tasks). Goal progress is
3 / 4 = 75%. The extra completed tasks do not change it.

The progress bar in the interface shows the formula in words under each bar
so the number is always explainable.

### Syllabus topics and progress

Approving a syllabus with a goal copies the selected topics into the goal as
normal `topics` (linked through `topics.syllabus_topic_id`). They count in goal
and subject progress like any other topic. Editing the syllabus later never
deletes a goal topic that has tasks. Deleting the syllabus never deletes goal
topics or tasks; only the syllabus link is cleared.

### Flexible deadlines

Only `start_date` and `deadline` are stored (`deadline` is NULL when there is
no fixed deadline). Days, weeks, months, years and custom end dates all become
these same two dates. Total duration, elapsed time, remaining time and days
remaining are computed from them in `lib/goals/duration.js`.

### Missed tasks

A task is missed when `is_completed = false` and `scheduled_date < today`.
Missed is derived, never stored. The suggested reschedule uses the profile's
daily study hours (2 hours if not set) and weekly study days, and counts
pending tasks already on each day, so no day goes over its limit. Tasks larger
than a full day go to the study day with the most free room.

### AI plan tasks

A generated study plan is only a draft in `ai_plan_generations`,
`study_plan_days` and `study_plan_items` until the student approves it.
`approvePlan` copies the draft items into `study_tasks` for the goal, each
linked through `source_plan_item_id`. After that they are normal tasks: they
count in progress, can be completed, edited, moved, duplicated or deleted in
the Daily Planner, and a missed plan task appears in the reschedule panel.
Locking a proposal day protects that day from regeneration. Locking a task in
the planner protects the task when a later plan is approved with replace.

---

## 8. What the database protects

- **Every user-owned table** has RLS. A signed-in user can only select, insert,
  update and delete rows where `user_id = auth.uid()`.
- `profiles` is keyed by `id` and has the same owner-only rules.
- New rows default `user_id` to `auth.uid()`. The insert policy also rejects any
  other `user_id`.
- The `anon` role has no access to public tables.
- The `syllabi` storage bucket is private. Access is limited to the user's own
  folder inside `storage.objects`.
- The profile creation trigger runs as `SECURITY DEFINER` with a locked
  `search_path`, so sign-up cannot be used to write arbitrary data.

 Child rows reference parents by id. RLS blocks access to other users' rows,
and Phase 3 server actions also check that every referenced `goal_id`,
`subject_id` and `topic_id` belongs to the signed-in user and to the same
hierarchy before a write (`lib/server/ownership.js`). The user id always comes
from verified token claims, never from the client payload. Later phases that
add new tables or actions (plans, mock tests) must use the same checks.

## Phase 7 — Focus Mode and Notes & Bookmarks

This phase turns the two route shells into working tools: a Pomodoro timer with saved session history, and notes and bookmarks linked to goals, subjects and topics.

### What is built

- **Focus Mode** (`/focus`) has Focus, Short break and Long break modes. Focus length is adjustable from 1 to 240 minutes. Start, pause, reset and skip controls run the timer from a wall-clock deadline, so it stays accurate in a background tab. Only completed focus blocks are saved to `focus_sessions` (`started_at`, `ended_at`, `planned_minutes`, `actual_minutes`). Each block can be linked to a goal, subject and topic. Session history shows the linked path, and totals show sessions, total time and today's time. A long break follows every fourth saved block.
- **Notes & Bookmarks** (`/notes`) has two tabs. Notes hold a title, content, comma-separated tags, a pin flag and optional goal, subject and topic links. Pinned notes sort first, then by last update. Bookmarks hold a title, an `http://` or `https://` link, description, tags and the same links. Both tabs have search across text and tags. Bookmark titles open in a new tab with `noopener noreferrer`.

### Tables

No new migration is needed. `focus_sessions`, `study_notes` and `bookmarks` already exist in migration `0001` with `owner_all` RLS in `0003`. `updated_at` triggers already cover `study_notes` and `bookmarks`.

### Validation

Zod schemas live in `lib/validation/focus.js` and `lib/validation/notes.js`. Focus sessions check the minute ranges 1–240 and 0–240 and that `ended_at` is not before `started_at`. Bookmark links must start with `http://` or `https://`, matching the database check.

### Data

Loaders in `lib/data/focus.js` (`loadFocusWorkspace`) and `lib/data/notes.js` (`loadNotesWorkspace`).

### Server actions

- `app/actions/focus.js` — `saveFocusSession`, `deleteFocusSession`
- `app/actions/notes.js` — `createNote`, `updateNote`, `setNotePinned`, `deleteNote`, `createBookmark`, `updateBookmark`, `deleteBookmark`

Every action uses the shared `resolveTaskRefs` check, so goal, subject and topic links must belong to the signed-in user and to each other.

### Client components

- `components/focus/focus-view.jsx`
- `components/notes/notes-view.jsx`, `components/notes/note-form-modal.jsx`, `components/notes/bookmark-form-modal.jsx`

## Phase 6 — Academic Performance

This phase adds topic mastery, mock-test tracking with Recharts performance charts, the revision center, and the mistake book.

### What is built

- **Topic mastery** lives in the Subjects & Topics page (`/subjects`). Each topic holds attempted/correct/incorrect counts, self-assessment, last studied, last revised, and notes. Mastery level is computed from raw counts plus self-assessment and is not weak from a single wrong answer.
- **Mock tests** (`/tests`) record name, category, subject, date, total/obtained marks, correct/incorrect/unattempted, time taken, rank, percentile, source and remarks. Score %, accuracy %, attempt rate, correct % and marks lost are calculated from the saved values. Recharts draws a score+accuracy line chart, a subject-wise bar chart and a category comparison bar chart, with date range, category and subject filters. Best and lowest scores are shown. Subject breakdown rows are optional and power the charts.
- **Revision center** (`/revision`) schedules revisions per topic, either one date or the full interval schedule. It marks revisions revised, can auto-schedule the next revision at `today + next interval`, moves a revision to another date, and deletes revisions. Intervals are configurable in the profile.
- **Mistake book** (`/mistakes`) records the question, subject, topic, mistake category, correct explanation, source and resolution status. Open and resolved mistakes are shown in separate tabs.

### Package

- `recharts` ^3.11.3 is installed.

### Tables

All Phase 6 tables already exist in the schema migration: `topic_mastery`, `mock_tests`, `mock_test_subject_scores`, `revisions`, `mistake_book`. Profiles hold a `revision_intervals` array (default `[1,3,7,14,30]`). No new migration is needed.

### Validation

Zod schemas live in `lib/validation/mastery.js`, `lib/validation/tests.js`, `lib/validation/revision.js` and `lib/validation/mistakes.js`.

### Data

Loaders in `lib/data/performance.js`: `loadMasteryWorkspace` (subjects page), `loadTestsWorkspace`, `loadRevisionWorkspace`, `loadMistakesWorkspace`.

### Server actions

- `app/actions/mastery.js` — `saveMastery`
- `app/actions/tests.js` — `createTest`, `updateTest`, `deleteTest`
- `app/actions/revision.js` — `addRevision`, `completeRevision`, `rescheduleRevision`, `deleteRevision`, `saveRevisionIntervals`
- `app/actions/mistakes.js` — `createMistake`, `updateMistake`, `setMistakeResolved`, `deleteMistake`

### Client components

- `components/mastery/mastery-modal.jsx`, `components/mastery/mastery-view.jsx`
- `components/tests/test-charts.jsx` (Recharts), `components/tests/test-form-modal.jsx`, `components/tests/tests-view.jsx`
- `components/revision/revision-add-modal.jsx`, `revision-complete-modal.jsx`, `revision-reschedule-modal.jsx`, `revision-intervals-modal.jsx`, `revision-modals.jsx`, `revision-view.jsx`
- `components/mistakes/mistake-form-modal.jsx`, `components/mistakes/mistakes-view.jsx`

### Checklist

1. `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` set in `.env.local`.
2. SQL migrations (0001) and RLS (0003) applied.
3. `npm run build` passes.
4. Sign in, create a subject and topic, record a mock test, add a mistake, schedule a revision.
5. Check that charts are empty with no data, show real tests with data, and filters update the charts.
6. Check that status/priority labels are realistic, not fake.

The syllabus pipeline adds its own checks (`app/api/syllabus/*`,
`app/actions/syllabus.js`, `lib/server/syllabus.js`):

- Uploads are stored only at `syllabi/{verified user id}/{random file id}.pdf`.
  The bucket is private and previews use a 60-second signed link after an owner
  check.
- Extension, MIME type, size, `%PDF-` signature and parse errors are checked on
  the server before anything is stored or saved.
- Extracted text is sent to the AI provider only after the student ticks the
  consent box, and the request re-checks the owner and the draft status. The
  PDF file itself is never sent.
- AI output is validated with Zod before it is written. Uncertain items are
  flagged, exact duplicate names are removed with a note, and the student must
  approve the checklist before a goal can use the topics.
- Saving verifies that the goal id and every edited checklist id belong to the
  signed-in user and to this syllabus.

The study-plan module adds these checks (`app/api/plan/*`,
`app/actions/plans.js`, `lib/server/plans.js`):

- Every route and action takes the user id from verified token claims. The
  generation, day, item, goal and topic ids are loaded with an owner filter,
  so another user's id returns 404 or "not found". The same rules are enforced
  in the database by the `owner_all` RLS policies on `ai_plan_generations`,
  `study_plan_days` and `study_plan_items`.
- The feasibility check runs on the server from database topics and validated
  parameters before any AI call. A request that does not fit returns 422 with
  the reasons and no provider request is made. The client uses the same pure
  function only for live feedback.
- Consent is validated on every AI request: full plan generation, single-day
  regeneration and full-plan regeneration. AI keys stay in server environment
  variables. Only topic names, subject and chapter names, dates, hours and
  study preferences are sent; account details and database ids are not.
- Topics are sent to the model as numeric keys and mapped back on the server,
  so a model cannot point at another user's topic. AI output is validated with
  Zod; unknown topic keys and dates outside the plan are skipped with warnings.
- Editing actions work only while a generation is `proposed`. Approved
  proposals are read-only. Locked days are read-only in the UI and rejected on
  the server. Day regeneration keeps the old items until the new ones are
  stored, and rolls back on failure.
- Full regeneration preserves locked days, excludes their dates from the new
  AI request and deletes only the old draft generation. All-days-locked is
  refused with 409.
- `approvePlan` is the only action that writes `study_tasks`. It validates the
  stored items, claims the draft with a conditional `proposed → approved`
  update, and inserts tasks linked by `source_plan_item_id`. Existing
  completed and locked tasks are never deleted. Earlier pending, unlocked
  plan tasks are deleted only when the student picks replace in the approval
  dialog. Failed saves roll back inserted tasks and the status change.

## Phase 8 — Analytics and AI Study Assistant

This phase replaces the last two route shells with working pages from real data and the configured AI provider.

### What is built

- **Analytics** (`/analytics`) reads tasks, focus sessions, mock tests, topic mastery, mistakes and goals. It has a date range control (7, 30, 90 days, all time), four stat cards (study time, tasks completed with completion rate, active days with current and longest streak, average mock score and accuracy), five Recharts charts (study time by day, task completion by subject, mock test scores over time, topic mastery distribution, open mistakes by category) and a goal progress list. Every value is calculated from saved records. There is no fake data.
- **AI Study Assistant** (`/assistant`) is a chat page. It sends the student's question, the recent chat and a compact summary of the student's own data to the configured provider with `generateText`. The reply is plain text. Suggested questions are shown on the empty chat. The page has a **What the assistant can see** card with real counts. Without an AI key the page shows setup steps and no chat box. Chat history is saved in the browser (`localStorage`) only; there is no assistant table in the database.

### Tables

No new migration is needed. Analytics reads the existing Phase 3, 6 and 7 tables. The assistant reads a snapshot of the same tables on each request.

### Validation

Zod schema in `lib/validation/assistant.js` limits a message to 2000 characters and history to 20 messages of up to 4000 characters each.

### Data and helpers

- `lib/data/analytics.js` — `loadAnalyticsWorkspace`
- `lib/analytics/compute.js` — pure range, streak, chart and stat calculations
- `lib/data/assistant.js` — `loadAssistantSnapshot`
- `lib/assistant/context.js` — `buildAssistantContext`, `buildAssistantSummary`
- `lib/ai/assistant.js` — system prompt and `askAssistant` (server only)

### API route

- `app/api/assistant/chat/route.js` — `POST` with session check (401), Zod check (400), AI settings check (503), data snapshot load, provider call and clear error messages. No account details or database ids are sent to the provider.

### Client components

- `components/analytics/analytics-view.jsx`, `components/analytics/analytics-charts.jsx` (Recharts)
- `components/assistant/assistant-view.jsx`

---

## Phase 9 — Shared resource catalog and data model

This phase adds the first shared data: free resources that every signed-in student can see. No page is built in this phase.

### What is built

- **Catalog topic.** A shared topic is keyed by `exam + subject + topic`. The keys are lowercased and trimmed names (for example `cat` / `quantitative-aptitude` / `averages`). The exam comes from `goal.exam_name`; if it is empty, the goal title is used. The resource page shows this key, so the student knows which catalog the list uses.
- **Two resource types.** `youtube` (a YouTube video) and `notes` (a link to free notes or a PDF). The app stores a link, not a copy of the file.
- **Series.** Parts of one video topic share a `resource_series` row and have a `part_number`. Parts sort by `part_number`.

### Tables (migration `0007_shared_resources.sql`)

- `resource_topics` — `exam_key`, `exam_name`, `subject_key`, `subject_name`, `topic_key`, `topic_name`. Unique on the three keys. Any signed-in user can create a row (insert only, no edit).
- `resource_series` — `topic_id`, `title`, `created_by`.
- `resources` — `topic_id`, `series_id`, `part_number`, `resource_type` (`youtube`, `notes`), `title`, `url`, `youtube_video_id`, `channel_name`, `duration_seconds`, `view_count`, `like_count`, `stats_fetched_at`, `source` (`student`, `catalog`), `added_by`, `status` (`visible`, `hidden`), `report_count`. Unique on `(topic_id, youtube_video_id)` and on `(topic_id, lower(url))`, so the same link cannot be added twice to one topic.
- `resource_votes` — primary key `(resource_id, user_id)`. One helpful vote per student per resource.
- `resource_reports` — primary key `(resource_id, user_id)`. One report per student per resource (used in Phase 13).

### Access rules

- Any signed-in user can read `resource_topics`, `resource_series` and `resources` with `status = 'visible'`. This is the first cross-account read in the app.
- A user can insert a resource only with `added_by = auth.uid()`, and can update or delete only their own rows. Other users cannot edit or delete shared resources.
- Votes and reports are readable only by their owner. Other students never see who voted.
- Vote counts and the caller's own vote come from an RPC `list_topic_resources(p_topic_id uuid)`. It runs as `SECURITY DEFINER` with a locked `search_path`, requires a signed-in user, and returns resource rows with `vote_count` and `my_vote`. The `anon` role gets no execute grant.

### Helpers

- `lib/validation/resources.js` — Zod schemas for a resource and a vote.
- `lib/resources/keys.js` — `catalogKeys(goal, subject, topic)` slug helper.
- `lib/data/resources.js` — load the catalog list for a user topic and create the catalog topic when it is missing.

### Check

- Apply the migration on a test project. Two accounts with the same goal exam, subject and topic name get the same catalog topic.
- A signed-in user can read only visible resources and cannot read another user's vote rows.

---

## Phase 10 — Topic resource list, voting and ranking

This phase gives each planner task a route to free resources for its topic, with votes and a ranked list.

### What is built

- **Entry from the daily planner.** A task linked to a topic gets a **Resources** button. It opens `/resources/[topicId]?task=[taskId]`. Without a task id the page still works from the student's topic. The page shows the goal, subject and topic path, the catalog key, and a back link to the planner.
- **Add a resource.** A form takes a URL, a title and an optional series name and part number. YouTube links are detected from `watch?v=`, `youtu.be/`, `/shorts/` and `/embed/` URLs. Links that are not YouTube are saved as `notes`. A duplicate link in the same topic is rejected with a clear message.
- **Resource details.** For YouTube links the app reads the title, channel, duration, views and likes. With `YOUTUBE_API_KEY` set it uses the YouTube Data API v3 (server only). Without the key it uses YouTube oEmbed for the title and channel, and leaves the stats empty. The student can edit the title before saving.
- **Vote.** Each resource has a **Helpful** button and a count. A click votes; a second click removes the vote. The button needs a signed-in student. The list labels the student's own resources as **Your resource** and other student additions as **Added by a student**, with no name.
- **Ranking** in `lib/resources/rank.js` (pure function, same result on every load):
  1. Only resources for the catalog topic that matches the student's exam are shown. Resources marked `hidden` are left out.
  2. Resources with at least one vote come first, sorted by vote count (highest first). Ties use YouTube views, then likes, then newest.
  3. Resources with no votes come next, sorted by YouTube views, then likes, then newest. If a resource has no YouTube stats, it goes after the ones with stats.
  4. Series parts stay in part order inside this sort only when they have the same vote result; normally each part ranks on its own.
- **Filters.** Tabs for All, Videos and Notes. An empty topic shows the add form and a short message.

### Files

- `app/(app)/resources/[topicId]/page.js`
- `app/actions/resources.js` — add, delete own, vote, remove vote.
- `lib/youtube/url.js`, `lib/youtube/metadata.js`
- `lib/resources/rank.js`, `lib/data/resources.js`, `lib/validation/resources.js`
- `components/resources/resource-list.jsx`, `resource-card.jsx`, `resource-form-modal.jsx`

### Check

- Account A adds a video and notes link. Account B with the same exam, subject and topic sees both, votes for the video, and the video moves above the unvoted notes.
- With no votes, the YouTube resource with more views comes first.
- A second vote from the same account does not raise the count. A duplicate link is rejected.

---

## Phase 11 — Focus study page, auto-complete and next part

This phase adds a full-screen study page. It shows only the resource and a few controls, with no app navigation.

### What is built

- **Route.** `/study/[taskId]?resource=[resourceId]` sits outside the `(app)` layout, so the app shell and sidebar are not shown. The page shows the topic name, part label (for example **Part 2 of 4**), a **Back to resources** link, the player or notes viewer, and a **Change resource** link. The task and resource must belong to the signed-in student's topic.
- **YouTube player.** The page loads the YouTube IFrame API with a script tag; no new package is added. The player fills the page width. A small strip shows the title, channel and part number.
- **Next part.** When a video ends (player state `ENDED`), the page opens the next visible part of the same series and calls `playVideo`. If the browser blocks the sound autoplay, the next part loads and waits for Play. The last part has no next part.
- **Notes viewer.** A notes link is shown in a frame. Many sites block frames, so the page always shows an **Open in new tab** button and a notice when the frame does not load. PDF links use the browser PDF viewer. The page has a **Finish studying** button because the app cannot detect reading.
- **Auto-complete.** When the last part ends, a single video ends, or the student presses **Finish studying** on notes, a server action marks the planner task from the URL as complete. The action checks that the task belongs to the student and does nothing if it is already complete. The action also sets `topic_mastery.last_studied_at` to now.
- **Why this marks the topic complete.** Topic completion is derived from completed tasks (see section 7). The study page never writes a completion flag to `topics`. After the task is complete, progress, analytics and the revision center show the topic as complete without extra code.
- **Result screen.** After completion the page shows **Topic complete** with links to the planner and the next open task. Watching again does not complete other tasks.

### Files

- `app/study/[taskId]/page.js`, `app/study/layout.js`
- `app/actions/study.js` — `completeStudyTask`
- `lib/data/study-page.js` — task, topic, series and resource loader
- `components/study/study-view.jsx`, `youtube-player.jsx`, `notes-viewer.jsx`

### Check

- Open a task from the planner, watch a single video to the end: the task is complete, the topic is complete, and the planner and analytics update.
- A three-part series plays part 1, starts part 2 by itself, and completes the task only when part 3 ends.
- A notes link with frame blocking shows the notice and the open button; **Finish studying** completes the task.

---

## Phase 12 — Topic doubt chatbot

This phase adds a small chatbot on the study page. It answers questions about the current topic only, and the student can turn it on and off.

### What is built

- **Toggle.** A **Doubt helper** button sits at the top corner of the study page. The on/off choice is saved in the browser per student. When it is off, the panel is closed and no request is sent. When it is on, the panel shows a short chat with suggested questions about the topic (for example "Explain this step again" or "Give me one practice question").
- **Topic-scoped answers.** The server sends the model only the current topic context: goal exam, subject, topic name, chapter, topic description, current resource title, channel, current part and the playback time in seconds. The system prompt limits the helper to this topic. It tells the model to say plainly when a question is outside the topic and to point the student to the main study assistant. It forbids invented facts, database ids and hidden rules. The context is sent inside data tags, like the Phase 8 assistant.
- **No transcript in this phase.** The helper does not read the video transcript. It can still explain the topic and the part the student is watching. A transcript can be added later when captions are available.
- **Chat history.** Kept in the page memory only and cleared on reload. Nothing is saved to the database.
- **Limits.** Same guards as the Phase 8 assistant: 401 without a session, 400 on bad input, 413 on a body over 100000 bytes, 503 when no AI key is set, 429 when the provider rate-limits. A message is limited to 2000 characters. The panel does not send a request while an answer is loading.

### API route and helpers

- `app/api/study/chat/route.js` — `POST`, checks the session, verifies that the task belongs to the student, loads the topic context, calls the model.
- `lib/validation/study-chat.js`
- `lib/data/study-context.js`
- `lib/ai/topic-tutor.js` — system prompt and `askTopicTutor` (server only), uses `generateText` from the existing provider layer so all four providers work.
- `components/study/tutor-panel.jsx`

### Check

- Ask a question about the topic: the answer uses the topic name and the current part.
- Ask about another topic: the helper says it can only help with this topic.
- Turn the toggle off, then ask a question: no request appears in the network log. Turn it back on: chat works again.
- With no AI key, the panel shows the setup message and no input box.

---

## Phase 13 — Catalog seeding, reports and docs

This phase fills empty topics and keeps shared resources clean.

### What is built

- **Catalog seeding.** `scripts/discover-resources.mjs` is an operator script that runs with the Supabase service role key and `YOUTUBE_API_KEY`. It reads a list of exam, subject and topic names (from a JSON file or from existing `resource_topics`), searches YouTube Data API v3 for free videos for each topic, and inserts the best matches as `source = 'catalog'`, `status = 'visible'` with their stats. It never uses AI to invent links. Running it again does not add duplicates. The script stops with a clear message when the daily API quota is used.
- **Reports.** Each resource card gets a **Report** action with four reasons: wrong topic, broken link, not free, other. A student can report a resource once. When three different students report a resource, the status changes to `hidden` through a database function. Hidden resources stay visible to the student who added them with a **Hidden after reports** badge. A student can delete their own hidden resource.
- **Topic name merging.** When students use different names for the same topic (for example `QA` and `Quantitative Aptitude`), an operator function `merge_resource_topics(from_id, to_id)` moves resources, series and votes to the target catalog topic and deletes the empty row. It runs with the service role only.
- **Docs.** Add `YOUTUBE_API_KEY` to `.env.example` (server only, no `NEXT_PUBLIC_` prefix) and document it in the AI provider and manual configuration sections. Add the new migration to the migration order. Add the two-account test steps to the test checklist. Add short steps to get a YouTube Data API key from Google Cloud.

### Files

- `scripts/discover-resources.mjs`, `scripts/seed-topics.example.json`
- `supabase/migrations/0008_resource_reports.sql`
- `components/resources/resource-report-modal.jsx`, `app/actions/resources.js` (report action)
- Updates to `SETUP.md` and `.env.example`

### Check

- Seed one topic with the script, then open it as a student: catalog videos appear with YouTube stats and rank by views when there are no votes.
- Report a resource from three accounts: it hides for other students and stays visible to the owner with the badge.
- Merge two catalog topics with different names: resources from both are on one list.

### Not in this phase

- No PDF file upload. Students share notes by link.
- No downvotes and no answer threads on reviews.
- No admin page. Reports hide automatically and operators use scripts.
- No transcript-based answers and no notifications.

---

## 9. Project structure

```text
app/
  layout.js                  Root layout (fonts, metadata, toast provider)
  globals.css                Tailwind v4 theme and design tokens
  page.js                    Landing page
  not-found.js               404 page
  auth/
    layout.js                Split-screen auth layout
    login, signup, forgot-password, reset-password pages
    callback/route.js        Exchanges email/reset links for a session
  onboarding/page.js         Optional profile setup after sign-up
  api/
    syllabus/upload/route.js Validate PDF, extract text, store privately,
                             duplicate check, save draft
    syllabus/extract/route.js AI syllabus analysis (consent required)
    syllabus/[id]/file/route.js Signed 60-second PDF preview URL (owner only)
    plan/generate/route.js   Feasibility check, then AI plan proposal
    plan/regenerate-day/route.js AI items for one unlocked plan day (consent)
    assistant/chat/route.js  AI Study Assistant chat (session, data snapshot, AI)
  actions/
    profile.js               Server action: save profile
    goals.js                 Goal CRUD, pause, resume, archive, restore
    subjects.js              Subject and topic CRUD
    tasks.js                 Task CRUD, complete, duplicate, reschedule,
                             missed-task suggestion and apply
    syllabus.js              Blank checklist, approve/save, delete syllabus
    plans.js                 AI goal from syllabus, plan item CRUD, day lock,
                             exclude topic, discard draft, approve plan
    mastery.js               Topic mastery save
    tests.js                 Mock test CRUD
    revision.js              Revision add, complete, reschedule, delete, intervals
    mistakes.js              Mistake book CRUD, resolve/reopen
    focus.js                 Save and delete focus sessions
    notes.js                 Note and bookmark CRUD, pin note
  (app)/
    layout.js                Protected shell (sidebar, mobile nav, user menu)
    dashboard/page.js        Real stats, today's plan, active goal progress
    goals/page.js            Goal list with status tabs
    goals/[id]/page.js       One goal: progress, timeline, subjects, tasks
    planner/page.js          Daily planner (day, week, month, list)
    planner/plan/page.js     Plan chooser or feasibility-and-settings builder
    planner/plan/[id]/page.js Proposal review, editing and approval
    subjects/page.js         Subjects and topics overview across goals
    syllabus/page.js         Syllabus list, tabs, upload, blank checklist
    syllabus/[id]/page.js    Review checklist, AI analysis panel, approval
    tests, revision, focus, mistakes, notes, analytics, assistant,
    settings pages
components/
  ui/                        Button, Input, Select, Textarea, Field, Checkbox,
                             Card, Badge, Progress, Skeleton, Spinner,
                             EmptyState, ErrorState, Modal, Toast, ConfirmDialog
  layout/                    AppShell, nav items, PageHeader, ModuleShell, SetupNotice
  auth/                      Login, signup, forgot and reset forms
  profile/                   ProfileForm (onboarding + settings)
  goals/                     GoalFormModal, GoalsView, GoalDetailHeader,
                             SubjectManager, SubjectFormModal, TopicFormModal
  planner/                   PlannerView, TaskFormModal, TaskItem
  syllabus/                  SyllabusManager, UploadModal, SyllabusReview,
                             SyllabusChecklist, checklist modals
  plans/                     PlanGoalChooser, PlanBuilder, FeasibilityPanel,
                             AiGoalModal, PlanProposal, PlanItemModal,
                             PlanApprovalModal, PlanRegenerateModal
  mastery/                   MasteryView, MasteryModal
  tests/                     TestsView, TestFormModal, TestCharts (Recharts)
  revision/                  RevisionView and revision modals
  mistakes/                  MistakesView, MistakeFormModal
  focus/                     FocusView (Pomodoro timer and session history)
  notes/                     NotesView, NoteFormModal, BookmarkFormModal
  analytics/                 AnalyticsView, AnalyticsCharts (Recharts)
  assistant/                 AssistantView (chat, saved in the browser)
  brand.jsx
lib/
  supabase/env.js            Reads public env values
  supabase/client.js         Browser client
  supabase/server.js         Server client + getClaims helper
  supabase/proxy.js          Session refresh and route protection
  data/study.js              Server-only queries for goals, planner, subjects
  data/syllabus.js           Server-only queries for syllabus list, tree, review
  data/plans.js              Server-only queries for plan builder and proposal
  data/performance.js        Server-only queries for mastery, tests, revision,
                             mistakes
  data/focus.js              Server-only queries for focus sessions and links
  data/notes.js              Server-only queries for notes, bookmarks and links
  data/analytics.js          Server-only queries for the Analytics page
  data/assistant.js          Server-only data snapshot for the assistant
  analytics/compute.js       Pure analytics ranges, streaks, stats and series
  assistant/context.js       Pure assistant data summary and visible counts
  ai/assistant.js            Assistant prompt and askAssistant (server only)
  pdf/extract.js             PDF validation, pdfjs-dist text extraction, hashing
  ai/provider.js             AI provider layer (OpenAI, Gemini, Anthropic)
  ai/syllabus-extractor.js   Syllabus prompt, JSON parsing, analysis
  ai/plan-generator.js       Plan prompts, JSON validation, normalisation
  plans/feasibility.js       Pure feasibility check, estimates, suggestions
  syllabus/checklist.js      Pure checklist helpers (selection, search, reorder)
  syllabus/constants.js      Shared syllabus constants and file size format
  goals/duration.js          Flexible deadline and timeline helpers
  goals/view.js              View models for goal cards and subject blocks
  progress.js                Shared progress formula (goals and subjects)
  planner/constants.js       Task types, priorities, labels
  planner/tasks.js           Missed check, sorting, name decoration
  planner/recurrence.js      Repeat rules and matching dates
  planner/reschedule.js      Missed-task schedule suggestion
  server/action-context.js   Server action auth context (verified claims)
  server/ownership.js        Owner checks for goals, subjects, topics, tasks
  server/syllabus.js         Structure sync, goal topic copy, selection cleanup
  server/plans.js            Save approved plan, totals, generation delete
  validation/                Zod schemas (auth, profile, goals, subjects, tasks,
                             syllabus, plans)
  auth-errors.js             Friendly auth error messages
  utils.js                   cn(), safeNextPath()
proxy.js                     Next.js 16 proxy entry (former middleware.js)
supabase/migrations/         Six SQL files, run in order (0006 is Phase 4)
.env.example                 Environment variable template
```

Note: Next.js 16 renamed `middleware.js` to `proxy.js` and the export to
`proxy`. If you downgrade to Next.js 15 or earlier, rename the file to
`middleware.js` and the function to `middleware`.

---

## 10. AI provider setup (syllabus analysis and study plans)

AI syllabus analysis and AI study-plan generation work with one provider:
**OpenAI**, **Google Gemini**, **Anthropic Claude** or **Groq**. Both use the same
provider layer (`lib/ai/provider.js`), and the AI Study Assistant uses the same layer.

### 10.1 Add the values to `.env.local`

```dotenv
AI_PROVIDER=openai
AI_API_KEY=your_actual_api_key
AI_MODEL=your_supported_model_name
```

- `AI_PROVIDER` must be `openai`, `gemini`, `anthropic` or `groq` (lower case).
- `AI_API_KEY` is billed by your provider. AI usage is not free. Check current
  pricing and usage limits with your provider.
- `AI_MODEL` must be a model your account can use. Model names change over
  time; check the provider's model list before you pick one.
- Restart the dev server after changing `.env.local`.
- Keys stay on the server. They are never sent to the browser and never logged.

The app works without these values. Upload, text extraction and the manual
checklist still work, and the review screen explains what is missing. For
study plans, the builder shows setup steps instead of a generate button,
Regenerate actions are hidden, and the Daily Planner still works by hand.

### 10.2 OpenAI

1. Create an API key at <https://platform.openai.com/api-keys>.
2. Put it in `.env.local`:
   ```dotenv
   AI_PROVIDER=openai
   AI_API_KEY=sk-...
   AI_MODEL=gpt-6.2-sol
   ```
3. Other model examples (check your OpenAI model page for current IDs):
   `gpt-6.3-astra` (strongest), `gpt-6-luna` (cheapest).
4. The app calls `POST https://api.openai.com/v1/chat/completions` with JSON
   mode (`response_format: { "type": "json_object" }`).

### 10.3 Google Gemini

1. Create an API key in Google AI Studio at <https://aistudio.google.com/app/apikey>.
2. Put it in `.env.local`:
   ```dotenv
   AI_PROVIDER=gemini
   AI_API_KEY=AIza...
   AI_MODEL=gemini-3.8-flash
   ```
3. Other model examples (check the Gemini API model page for current IDs):
   `gemini-3.5-flash-lite` (cheaper), `gemini-4-carbon` (strongest).
4. The app calls `POST https://generativelanguage.googleapis.com/v1beta/models/<model>:generateContent`
   with the key in the `x-goog-api-key` header and `responseMimeType: application/json`.

### 10.4 Anthropic Claude

1. Create an API key in the Claude console at <https://console.anthropic.com/settings/keys>.
2. Put it in `.env.local`:
   ```dotenv
   AI_PROVIDER=anthropic
   AI_API_KEY=sk-ant-...
   AI_MODEL=claude-sonnet-5-6
   ```
3. Other model examples (check the Claude models page for current IDs):
   `claude-haiku-5-5` (fast and cheaper), `claude-opus-5-6` (strongest).
4. The app calls `POST https://api.anthropic.com/v1/messages` with the key in
   the `x-api-key` header and `anthropic-version: 2023-06-01`.

### 10.5 Groq

1. Create an API key in the Groq console at <https://console.groq.com/keys>.
2. Put it in `.env.local`:
   ```dotenv
   AI_PROVIDER=groq
   AI_API_KEY=gsk_...
   AI_MODEL=llama-3.3-70b-versatile
   ```
3. Other model examples (check the Groq model list for current IDs):
   `llama-3.1-8b-instant` (faster and cheaper), `openai/gpt-oss-120b` (stronger reasoning).
4. The app calls `POST https://api.groq.com/openai/v1/chat/completions` with the
   Groq key in the `authorization` header (`Bearer`). The request format is the
   same as OpenAI, with JSON mode (`response_format: { "type": "json_object" }`).
   If a model does not support JSON mode, the provider error message says so;
   pick another Groq model.

### 10.6 How to test the connection

1. Restart the dev server after saving `.env.local`.
2. Open **Syllabus Manager**, upload a text-based syllabus PDF and open the
   draft.
3. The **AI analysis** card shows the provider and model. Tick the consent box
   and click **Analyze with AI**.
4. A working setup fills the checklist and shows the analysis confidence and
   any notes from the analysis.
5. Without a key, the card shows "AI provider is not configured" with the
   missing variable names. A model name error appears as "could not find the
   model". Both come from the setup checks, not from a code error.
6. To test study-plan generation with the same key, open `/planner/plan`, pick
   a goal with topics and follow section 6.8.

### 10.7 Consent, privacy and limits

- The PDF file is never sent to the provider. Only the plain text extracted
  from it is sent.
- The app asks for consent with a checkbox before every analysis and sends
  only when it is ticked.
- Text longer than 100,000 characters is cut for the request, and the review
  screen shows a warning that topics near the end may be missing.
- The AI answer is validated with Zod. If it fails validation, nothing is
  replaced; the old checklist stays and you see an error message.
- For study plans, only topic names, subject and chapter names, dates, hours,
  holidays and study preferences are sent. No email, name, account id or
  database id is sent; topics are referenced by small numeric keys.
- Consent is required again before generating a plan, regenerating one day
  and regenerating the whole plan.
- Plan answers are validated and normalised. Unknown topic keys and dates
  outside the plan dates are skipped and listed as warnings. Nothing is added
  to the planner until the student approves the proposal.

### 10.8 Common API errors

| Message | Cause | Fix |
| --- | --- | --- |
| `AI analysis is not configured...` | One or more of `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` is empty | Fill all three in `.env.local` and restart the server |
| `... must be openai, gemini, anthropic or groq` | Unknown provider name | Use one of the four exact values |
| `... rejected the API key` | Wrong, revoked or restricted key | Create a new key and update `AI_API_KEY` |
| `... could not find the model` | Model ID is not available to your account | Copy the exact model ID from the provider's model list |
| `... rate limiting requests or the account has no credit left` | Quota or billing limit | Wait, check your plan and billing |
| `... rejected the request` | Bad parameter, for example an unsupported model or JSON mode | Check `AI_MODEL` and the provider message in the error |
| `Could not reach the AI provider` | No internet, firewall or proxy | Check the network on the server |
| `AI answer was not valid JSON` or `did not match the expected format` | The model ignored the JSON rules | Click **Analyze again with AI**. If it repeats, try another model |
| `AI could not find any syllabus topics` | The text has no usable structure | Check the extracted text, or add topics by hand |
| `The AI plan did not match the expected format...` | The model broke the JSON rules for a plan | Try again, regenerate the day, or try another model |
| `The AI answer did not include any usable plan items` | Every item pointed at an unknown topic or a date outside the plan | Try again, regenerate the day, or check that the goal still has its topics |

Phases 4 and 5 use `generateJson` from the same provider layer. The AI Study
Assistant uses `generateText` from the same layer.

---

## 11. Troubleshooting

| Symptom | Fix |
| --- | --- |
| Full-page notice "Connect Supabase to continue" | `.env.local` is missing or empty. Add both `NEXT_PUBLIC_SUPABASE_*` values and restart the dev server. |
| Settings shows "Your profile could not be loaded" | The SQL migrations were not run. Run the six files in order (section 4.4). |
| "Could not load your syllabuses" or "column ... does not exist" | SQL migration 0006 was not run | Run `20261224000006_syllabus_pipeline.sql` in SQL Editor |
| Upload says "Could not store the PDF in private storage" | Storage migration 0004 was not run, or the `syllabi` bucket is missing | Run file 4 again and check the private `syllabi` bucket |
| Scanned PDF message | The PDF has no selectable text (image-only) | Upload a text-based PDF, or use **New blank checklist** and add topics by hand. OCR is not available yet. |
| AI card says "AI provider is not configured" | AI environment values are empty | See section 10 |
| Sign-up succeeds but no profile row appears | The `on_auth_user_created` trigger from file 2 is missing. Re-run file 2. |
| Email link opens `localhost` but you use another port | Add the exact URL (for example `http://localhost:3001/**`) to Supabase Redirect URLs, or run on port 3000. |
| "Too many attempts" on auth | Supabase built-in email rate limit. Wait a few minutes. |
| Reset link says invalid or expired | Links are single-use and time-limited. Request a new one and open it in the same browser. |
| "Auth session missing" after clicking an email link | The link was opened in a different browser than the one used to request it. Request a new link. |
| Study plan builder says "AI provider is not configured" | AI environment values are empty | See section 10. The Daily Planner still works by hand |
| "This plan has ... topics" or "One AI proposal can cover up to 45 study days" | The plan is larger than one proposal can hold | Untick topics, raise daily hours, or split the goal into smaller goals |
| "There are no study days between the start date and the target deadline" | No picked study day falls before the target | Pick a later target date, add study days, or remove holidays |
| "The AI plan did not match the expected format" | The model ignored the JSON rules | Click Generate again, regenerate the day, or try another model |
| "The AI provider took too long to answer" in the assistant | The model is slow, busy or not available on the current endpoint | Set `AI_MODEL` to a responsive model for your provider and restart the server |
| "This day is locked" or "That day is locked" | You tried to edit, exclude or regenerate a locked day | Unlock the day first |
| "Only a draft proposal can be..." or "This plan was already approved or discarded" | The proposal is no longer a draft | Reload the page. Approved plans are read-only; build a new plan from the goal page |
| "Could not load this plan proposal" or missing relation errors | SQL migrations 0001 to 0006 were not run | Run the six files in order (section 4.4) |
| Build fails with missing env | Public Supabase values are read at runtime; if you want the landing page to work before setup, leave them empty. Set them before testing auth. |

---

## 12. Manual configuration still needed

- [ ] Create a Supabase project
- [ ] Put the project URL and publishable/anon key in `.env.local`
- [ ] Run the six SQL migrations in order
- [ ] Confirm the `syllabi` bucket is private and has the four storage policies
- [ ] Set the Site URL and Redirect URLs in Supabase Auth
- [ ] (Optional) Turn off email confirmation for local testing
- [ ] (For AI syllabus analysis and study plans) Add `AI_PROVIDER`, `AI_API_KEY` and `AI_MODEL` (section 10)

Phases 5, 6, 7 and 8 need no new SQL migration and no new environment variable.
The AI Study Assistant uses the same `AI_PROVIDER`, `AI_API_KEY` and
`AI_MODEL` values as sections 10.1 to 10.5.
