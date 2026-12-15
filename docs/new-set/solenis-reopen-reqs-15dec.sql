-- 15 Dec: Solenis (Novi) asked to reactivate R0024651 Product Coordinator I, R0031889 Product Coodinator-3,
-- R0033509 Global Classification Specialist II. All three were cancelled by solenis-cancel-empty-reqs.sql
-- (13 Dec tidy-up), not by the duplicate clean-up. Re-opens the ORIGINAL copy of each (first import,
-- "List_of_Open_Job_Reqs 10-12.xlsx") to DRAFT so it can be edited and submitted for HR-head approval.
-- The second-file duplicates of R0024651 / R0031889 stay cancelled.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-reopen-reqs-15dec.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set ADMIN 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;
CREATE TEMP TABLE reopen ON COMMIT DROP AS
SELECT r.id FROM requisitions r
 WHERE r.tenant_id = :'T' AND r.status = 'cancelled'
   AND r.id IN ('e5a734b4-deab-4399-bc24-f20df04e1fbe',  -- R0024651 Product Coordinator I
                '78cbfd55-7b36-4025-af21-eb5e2073e5d6',  -- R0031889 Product Coodinator-3
                'a9546bfe-30d2-43ef-8b67-1076a9db1bd7'); -- R0033509 Global Classification Specialist II
DO $$ BEGIN IF (SELECT count(*) FROM reopen) <> 3 THEN RAISE EXCEPTION 'expected 3 cancelled reqs'; END IF; END $$;
INSERT INTO requisition_state_transitions (id, tenant_id, requisition_id, from_status, to_status, transitioned_by, transitioned_at, reason, metadata)
SELECT gen_random_uuid(), :'T', id, 'cancelled', 'draft', :'ADMIN', now(),
       'Re-opened at Solenis request (cancelled in error by 13 Dec tidy-up)', '{"source":"pilot_test_setup"}'::jsonb
  FROM reopen;
UPDATE requisitions SET status = 'draft', updated_at = now() WHERE id IN (SELECT id FROM reopen);
SELECT 'reopened' AS chk, p.title, r.status FROM requisitions r JOIN positions p ON p.id = r.position_id
 WHERE r.id IN (SELECT id FROM reopen) ORDER BY 2;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
