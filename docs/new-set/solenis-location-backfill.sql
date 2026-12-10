-- N-05: fill each application's current location from its parsed CV (current role's location, else the CV's city)
-- where none was given, so the "Current location required before Panel interview" gate doesn't block candidates
-- whose CV states it. Only fills blanks; never overwrites an answer.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-location-backfill.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
UPDATE applications a
   SET current_location = loc.v,
       screening_answers_source = COALESCE(a.screening_answers_source, 'parsed_cv'),
       screening_answers_updated_at = COALESCE(a.screening_answers_updated_at, now())
  FROM candidates c,
       LATERAL (SELECT COALESCE(NULLIF(btrim(c.parsed_skills->'current_role'->>'location'), ''),
                                NULLIF(btrim(c.parsed_skills->'personal'->>'location_city'), '')) AS v) loc
 WHERE a.tenant_id = :'T' AND c.id = a.candidate_id
   AND (a.current_location IS NULL OR btrim(a.current_location) = '')
   AND loc.v IS NOT NULL;
SELECT 'check' AS chk, count(*) FILTER (WHERE current_location IS NOT NULL) AS with_location, count(*) AS total
  FROM applications WHERE tenant_id = :'T';
SELECT 'nagaraj' AS chk, a.current_location FROM applications a JOIN candidates c ON c.id = a.candidate_id
  JOIN persons p ON p.id = c.person_id WHERE p.full_name = 'Nagaraj Hegde';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
