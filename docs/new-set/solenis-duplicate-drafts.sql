-- D-38 cleanup: the old "Save draft" bug left Ruth Pereira (AP Analyst) with 5 draft offers, superseded by the
-- offer extended on 25 Nov 11:30. Cancels those stale drafts and the HR-head approval request raised on one of
-- them (₹10 L), so the Offer approvals queue and the comp desk agree. Nothing is deleted.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-duplicate-drafts.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
CREATE TEMP TABLE stale ON COMMIT DROP AS
SELECT o.id FROM offers o
 WHERE o.tenant_id = :'T' AND o.status = 'drafted'
   AND EXISTS (SELECT 1 FROM offers newer WHERE newer.tenant_id = o.tenant_id AND newer.application_id = o.application_id
                AND newer.created_at > o.created_at AND newer.status IN ('extended','accepted','declined','expired'));
UPDATE approval_requests SET status = 'cancelled'
 WHERE tenant_id = :'T' AND subject_type = 'offer' AND status = 'pending' AND subject_id IN (SELECT id FROM stale);
UPDATE offers SET status = 'cancelled', cancelled_at = now(), cancelled_reason = 'Superseded by a later offer (duplicate draft)', updated_at = now()
 WHERE id IN (SELECT id FROM stale);
SELECT 'check' AS chk, pe.full_name, o.status, o.base_salary_inr_paise/100 AS base_inr, count(*)
  FROM offers o JOIN applications a ON a.id = o.application_id JOIN candidates c ON c.id = a.candidate_id JOIN persons pe ON pe.id = c.person_id
 WHERE o.tenant_id = :'T' AND o.id IN (SELECT id FROM stale) GROUP BY 2,3,4 ORDER BY 2;
SELECT 'pending offer approvals left' AS chk, count(*) FROM approval_requests WHERE tenant_id = :'T' AND subject_type = 'offer' AND status = 'pending';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
