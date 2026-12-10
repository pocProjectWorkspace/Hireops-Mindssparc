-- Re-queue AI scoring jobs that failed because the Anthropic credit balance ran out (8 Dec re-screen).
-- Run AFTER topping up credit. Usage: psql "$DB" -X -v apply=0|1 -f solenis-requeue-credit-failures.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
UPDATE ai_score_outbox
   SET status = 'pending', attempt_count = 0, last_error = NULL, claimed_at = NULL, claimed_by = NULL
 WHERE tenant_id = :'T' AND status = 'failed' AND last_error ILIKE '%credit balance is too low%';
SELECT 'after' AS chk, status, count(*) FROM ai_score_outbox WHERE tenant_id = :'T' GROUP BY 2 ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
