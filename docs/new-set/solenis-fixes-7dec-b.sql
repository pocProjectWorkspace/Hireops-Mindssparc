-- Follow-up to solenis-fixes-7dec.sql: the Workday import note also sits in jd_versions.summary (shown on the requisition page).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-fixes-7dec-b.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
UPDATE jd_versions
   SET summary = regexp_replace(summary,
         '^[^\n]*? \([^\n]*?\) in ([^\n]+?), (India - [^\n]+?)\. Imported from the Workday export "requisitions\.csv", Workday requisition (JR-\d+) — review and edit before submitting\.$',
         'Team: \1 · Location: \2 · Workday requisition \3'),
       updated_at = now()
 WHERE tenant_id = :'T' AND summary LIKE '%review and edit before submitting.%';
SELECT 'left' AS chk, count(*) FROM jd_versions WHERE tenant_id = :'T' AND summary LIKE '%review and edit%';
SELECT 'sample' AS chk, summary FROM jd_versions WHERE id = 'ec3d740e-8b98-4dee-8892-c39c00eff18e';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
