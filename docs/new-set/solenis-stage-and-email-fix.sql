-- 13 Dec (Novi retest list):
--  #5 The 6 shortlisted Accounts Payable candidates have Round 1 booked but still show Shortlisted. Those
--     bookings were created by the 8 Dec test-data script, which didn't move the stage (booking in the app
--     does). Moves each to Panel interview (tech_interview).
--  #6 Anika Raghavan: Round 1 was booked (→ Panel interview), then the candidate panel's old Advance button
--     (fixed in PR #50) moved her back to Recruiter review. Moves her to Panel interview.
--  Emails: re-queues the emails Resend rejected after the +candidates/+staff change (code fix deployed first).
-- Run AFTER the fix/novi-monday deploy. Usage: psql "$DB" -X -v apply=0|1 -f solenis-stage-and-email-fix.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set REC '900788f4-0b36-4107-824a-475ff4a8b384'
BEGIN;
CREATE TEMP TABLE mv ON COMMIT DROP AS
SELECT a.id, a.current_stage
  FROM applications a
 WHERE a.tenant_id = :'T'
   AND a.current_stage IN ('shortlisted', 'recruiter_review')
   AND EXISTS (SELECT 1 FROM interviews i WHERE i.application_id = a.id AND i.status = 'scheduled');
INSERT INTO application_state_transitions (id, tenant_id, application_id, from_stage, to_stage, transitioned_at, actor_membership_id, reason, metadata)
SELECT gen_random_uuid(), :'T', mv.id, mv.current_stage, 'tech_interview', now(), :'REC',
       'Round 1 is booked: stage brought in line with the interview', '{"source":"pilot_test_setup"}'::jsonb
  FROM mv;
UPDATE applications a SET current_stage = 'tech_interview', stage_entered_at = now(), updated_at = now()
  FROM mv WHERE a.id = mv.id;
SELECT 'moved to Panel interview' AS chk, p.full_name, mv.current_stage AS was
  FROM mv JOIN applications a ON a.id = mv.id JOIN candidates c ON c.id = a.candidate_id JOIN persons p ON p.id = c.person_id
 ORDER BY 2;

UPDATE notification_outbox
   SET status = 'pending', attempt_count = 0, last_error = NULL, claimed_at = NULL, claimed_by = NULL
 WHERE tenant_id = :'T' AND status = 'failed' AND last_error ILIKE '%only send testing emails%'
   AND created_at >= '2026-12-13 00:00+05:30';   -- only today's; older failures predate the redirect and are stale
SELECT 'emails re-queued' AS chk, count(*) FROM notification_outbox WHERE tenant_id = :'T' AND status = 'pending';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
