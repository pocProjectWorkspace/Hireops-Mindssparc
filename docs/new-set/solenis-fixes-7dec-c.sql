-- Follow-up 2: the requisition page renders jd_versions.ai_metadata.sections.summary (a third copy of the import note).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-fixes-7dec-c.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
UPDATE jd_versions
   SET ai_metadata = jsonb_set(ai_metadata, '{sections,summary}', to_jsonb(summary)),
       updated_at = now()
 WHERE tenant_id = :'T'
   AND ai_metadata->'sections'->>'summary' LIKE '%review and edit before submitting%'
   AND summary NOT LIKE '%review and edit%';
SELECT 'left' AS chk, count(*) FROM jd_versions WHERE tenant_id = :'T' AND ai_metadata::text LIKE '%review and edit before submitting%';
SELECT 'sample' AS chk, ai_metadata->'sections'->>'summary' FROM jd_versions WHERE id = 'ec3d740e-8b98-4dee-8892-c39c00eff18e';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
