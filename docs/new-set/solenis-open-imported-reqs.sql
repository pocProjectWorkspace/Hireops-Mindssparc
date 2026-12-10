-- Open the requisitions imported from Workday on 10 Dec so the team can upload CVs to them.
-- They were already approved in Workday (system of record); in HireOps they sat as drafts, and CV upload only
-- opens on posted requisitions. Moves each from draft to posted, records the transition, keeps everything else.
-- Note: none of them has a comp band yet (comp verdicts will show "No verdict" until one is set).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-open-imported-reqs.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set ADMIN 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;
CREATE TEMP TABLE opening ON COMMIT DROP AS
SELECT r.id FROM requisitions r
 WHERE r.tenant_id = :'T' AND r.status = 'draft' AND r.created_at >= '2026-12-10'
   AND EXISTS (SELECT 1 FROM requisition_state_transitions x WHERE x.requisition_id = r.id
                AND x.metadata->>'source' = 'workday_import_preview');
INSERT INTO requisition_state_transitions (id, tenant_id, requisition_id, from_status, to_status, transitioned_by, transitioned_at, reason, metadata)
SELECT gen_random_uuid(), :'T', o.id, 'draft', 'posted', :'ADMIN', now(),
       'Opened for candidates: imported from Workday, where it is already approved',
       '{"source":"pilot_test_setup"}'::jsonb
  FROM opening o;
UPDATE requisitions SET status = 'posted', posted_at = now(), updated_at = now() WHERE id IN (SELECT id FROM opening);
SELECT 'opened' AS chk, count(*) FROM opening;
SELECT 'status now' AS chk, status, count(*) FROM requisitions WHERE tenant_id = :'T' GROUP BY 2 ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
