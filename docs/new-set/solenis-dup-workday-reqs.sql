-- 13 Dec: four Workday requisitions were imported twice on 10 Dec (the second file put
-- "R0024651 Product Coordinator I (Open)" in the ID column, so the importer saw a new ID).
-- Cancels the LATER copy of each (09:53 import). None of the 8 has candidates or interviews.
-- Nothing is deleted. Usage: psql "$DB" -X -v apply=0|1 -f solenis-dup-workday-reqs.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set ADMIN 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;
CREATE TEMP TABLE dup ON COMMIT DROP AS
WITH f AS (
  SELECT DISTINCT ON (t.requisition_id) t.requisition_id,
         split_part(btrim(t.metadata->>'workdayJobRequisitionId'), ' ', 1) AS v, t.transitioned_at
    FROM requisition_state_transitions t
   WHERE t.tenant_id = :'T' AND t.metadata ? 'workdayJobRequisitionId'
   ORDER BY t.requisition_id, t.transitioned_at)
SELECT f.requisition_id AS id FROM f
 WHERE EXISTS (SELECT 1 FROM f f2 WHERE f2.v = f.v AND f2.transitioned_at < f.transitioned_at)
   AND NOT EXISTS (SELECT 1 FROM applications a WHERE a.requisition_id = f.requisition_id)
   AND NOT EXISTS (SELECT 1 FROM interviews i WHERE i.requisition_id = f.requisition_id);
INSERT INTO requisition_state_transitions (id, tenant_id, requisition_id, from_status, to_status, transitioned_by, transitioned_at, reason, metadata)
SELECT gen_random_uuid(), :'T', r.id, r.status, 'cancelled', :'ADMIN', now(),
       'Duplicate import of the same Workday requisition', '{"source":"pilot_test_setup"}'::jsonb
  FROM requisitions r WHERE r.id IN (SELECT id FROM dup);
UPDATE requisitions SET status = 'cancelled', updated_at = now() WHERE id IN (SELECT id FROM dup);
SELECT 'cancelled' AS chk, p.title, r.status FROM requisitions r JOIN positions p ON p.id = r.position_id WHERE r.id IN (SELECT id FROM dup) ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
