-- =====================================================================
-- 0141_ai_assessment_time_limit.sql — AI assessment timer (hand-written)
--
-- requisition_ai_assessments.time_limit_minutes — how long a candidate has
-- once they start the assessment. Recruiter-editable; changing it does not
-- re-open question approval and only affects assessments sent afterwards.
--
-- ai_interview_sessions.time_limit_minutes — the frozen copy taken when the
-- assessment is sent. NULL = untimed, which every existing session and every
-- non-assessment AI interview keeps. No backfill.
--
-- ai_interview_sessions.timed_out_at — set when a timed session is finalised
-- because the clock ran out. A fact for the human reviewer, never a score
-- and never an input to the evidence report's criteria (the 0119 stance).
--
-- Additive and re-runnable. No RLS change — the columns live on already
-- tenant-isolated tables.
-- =====================================================================
ALTER TABLE "requisition_ai_assessments" ADD COLUMN IF NOT EXISTS "time_limit_minutes" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "requisition_ai_assessments" DROP CONSTRAINT IF EXISTS "requisition_ai_assessments_time_limit_check";--> statement-breakpoint
ALTER TABLE "requisition_ai_assessments" ADD CONSTRAINT "requisition_ai_assessments_time_limit_check"
  CHECK ("time_limit_minutes" BETWEEN 5 AND 180);--> statement-breakpoint
ALTER TABLE "ai_interview_sessions" ADD COLUMN IF NOT EXISTS "time_limit_minutes" integer;--> statement-breakpoint
ALTER TABLE "ai_interview_sessions" ADD COLUMN IF NOT EXISTS "timed_out_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "ai_interview_sessions" DROP CONSTRAINT IF EXISTS "ai_interview_sessions_time_limit_check";--> statement-breakpoint
ALTER TABLE "ai_interview_sessions" ADD CONSTRAINT "ai_interview_sessions_time_limit_check"
  CHECK ("time_limit_minutes" IS NULL OR "time_limit_minutes" BETWEEN 5 AND 180);
