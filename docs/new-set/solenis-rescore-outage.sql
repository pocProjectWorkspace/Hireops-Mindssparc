-- N-35: re-queue the AI scoring jobs that gave up during the 14–17 Nov Anthropic credit outage.
-- The worker picks them up through the normal path (screening evidence + cost logging).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-rescore-outage.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
SELECT 'before' AS chk, o.status, count(*) FROM ai_score_outbox o WHERE o.tenant_id = :'T' GROUP BY 2;
UPDATE ai_score_outbox o
   SET status = 'pending', attempt_count = 0, last_error = NULL, claimed_at = NULL, claimed_by = NULL
  FROM applications a
 WHERE o.tenant_id = :'T' AND o.status = 'failed'
   AND a.id = o.application_id AND a.ai_score IS NULL
   AND a.current_stage NOT IN ('recruiter_rejected', 'withdrawn');
SELECT 'after' AS chk, o.status, count(*) FROM ai_score_outbox o WHERE o.tenant_id = :'T' GROUP BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
