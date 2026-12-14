-- 13 Dec (user decision "B + A(a)"): cancel the requisitions that have NO interview rounds, NO salary band
-- and NO candidates or interviews — the Workday imports of 10 Dec that nobody set up, plus one empty draft.
-- The "(Aug 2026)" copies are left untouched. Cancelled, not deleted (history kept, can be re-opened).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-cancel-empty-reqs.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set ADMIN 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;
CREATE TEMP TABLE empty_reqs ON COMMIT DROP AS
SELECT r.id, r.status
  FROM requisitions r JOIN positions p ON p.id = r.position_id
 WHERE r.tenant_id = :'T'
   AND r.status NOT IN ('cancelled', 'filled')
   AND p.title NOT ILIKE '%(Aug 2026)%'
   AND p.comp_band_max IS NULL
   AND NOT EXISTS (SELECT 1 FROM interview_plans ip WHERE ip.requisition_id = r.id)
   AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.requisition_id = r.id)
   AND NOT EXISTS (SELECT 1 FROM interviews i WHERE i.requisition_id = r.id);
INSERT INTO requisition_state_transitions (id, tenant_id, requisition_id, from_status, to_status, transitioned_by, transitioned_at, reason, metadata)
SELECT gen_random_uuid(), :'T', e.id, e.status, 'cancelled', :'ADMIN', now(),
       'Tidy-up: no interview rounds, salary band or candidates', '{"source":"pilot_test_setup"}'::jsonb
  FROM empty_reqs e;
UPDATE requisitions SET status = 'cancelled', updated_at = now() WHERE id IN (SELECT id FROM empty_reqs);
SELECT 'cancelled' AS chk, count(*) FROM empty_reqs;
SELECT 'status now' AS chk, status, count(*) FROM requisitions WHERE tenant_id = :'T' GROUP BY 2 ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
