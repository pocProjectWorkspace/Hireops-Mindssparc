-- Batch 1 data fixes (8 Dec): stale demo records that confuse testers.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-batch1-data.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;

-- N-14 / D-48: close interview rounds that will never happen.
--  * July–October demo rounds (all at 12:16 am import times) still "scheduled" → cancelled
--  * Jyothi Chowdary was rejected (Not selected) but her round stayed scheduled → cancelled
UPDATE interviews SET status = 'cancelled', updated_at = now()
 WHERE tenant_id = :'T' AND status = 'scheduled'
   AND (scheduled_start < '2026-11-01'
        OR application_id = 'e5660c09-6a69-4a1d-9bb8-373e82c6c099');

-- D-66: tenant metadata said Tokyo (ap-northeast-1); the database actually runs in
-- AWS ap-southeast-1 (Singapore). Record the real region.
UPDATE tenants SET primary_region = 'ap-southeast-1' WHERE id = :'T' AND primary_region = 'ap-northeast-1';

SELECT 'still-overdue' AS chk, count(*) FROM interviews
 WHERE tenant_id = :'T' AND status = 'scheduled' AND scheduled_start < now();
SELECT 'by-status' AS chk, status, count(*) FROM interviews WHERE tenant_id = :'T' GROUP BY 2 ORDER BY 2;
SELECT 'region' AS chk, primary_region FROM tenants WHERE id = :'T';

\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
