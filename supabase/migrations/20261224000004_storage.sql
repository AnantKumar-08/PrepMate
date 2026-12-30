-- ===========================================================================
-- PrepTrack · 0004 · Private storage for syllabus PDFs
-- Run after 0003_rls.sql.
--
-- Bucket "syllabi" is PRIVATE (public = false).
-- Files live at: syllabi/{auth.uid()}/{file_id}.pdf
-- Users can only read, upload, replace and delete files in their own folder.
-- Access from the app must use signed URLs or server-side downloads.
-- ===========================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('syllabi', 'syllabi', false, 15728640, array['application/pdf'])
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Read own files
drop policy if exists "syllabi_select_own" on storage.objects;
create policy "syllabi_select_own"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'syllabi'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Upload to own folder
drop policy if exists "syllabi_insert_own" on storage.objects;
create policy "syllabi_insert_own"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'syllabi'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Replace own files (new upload with upsert or overwrite)
drop policy if exists "syllabi_update_own" on storage.objects;
create policy "syllabi_update_own"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'syllabi'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  )
  with check (
    bucket_id = 'syllabi'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );

-- Delete own files
drop policy if exists "syllabi_delete_own" on storage.objects;
create policy "syllabi_delete_own"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'syllabi'
    and (storage.foldername(name))[1] = (select auth.uid()::text)
  );
