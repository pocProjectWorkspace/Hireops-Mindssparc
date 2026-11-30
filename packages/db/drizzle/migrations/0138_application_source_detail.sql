-- =====================================================================
-- 0138_application_source_detail.sql — DEMO-SOURCES (hand-written)
--
-- applications.source_detail — the specific channel inside a source
-- category, for applications that arrive through a tracked apply link
-- (`/t/<tenant>/apply/<req>?src=naukri`) or a job-board feed. The
-- application_source enum stays the category (job_board, referral, …);
-- this column carries WHICH board ("naukri", "linkedin", …) so the
-- recruiter surfaces can show "Job board · Naukri".
--
-- Nullable, additive, format-checked to the tracked-link key shape. No
-- backfill: existing applications simply have no channel detail.
-- No RLS change — the column lives on an already tenant-isolated table.
-- =====================================================================
ALTER TABLE "applications" ADD COLUMN "source_detail" text;--> statement-breakpoint
ALTER TABLE "applications" ADD CONSTRAINT "applications_source_detail_check"
  CHECK (source_detail IS NULL OR source_detail ~ '^[a-z0-9_]{1,40}$');
