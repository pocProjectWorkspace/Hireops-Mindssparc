-- 13 Dec (Solenis feedback): scheduling defaults.
--  - Panellists who haven't set availability are treated as BUSY (not free), so slots are only offered when
--    the panel has actually published availability. (Admin → Interview scheduling → "Treat panellists who
--    haven't set availability as free" = off.)
--  - Working hours 09:00–18:00 (was 09:30–18:30). Everything else unchanged. Editable later in the same screen.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-scheduling-defaults.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;
UPDATE tenants
   SET settings = jsonb_set(settings, '{scheduling}',
         COALESCE(settings->'scheduling', '{}'::jsonb)
         || '{"assumeWorkingHoursWhenNoAvailability": false, "workingHoursStart": "09:00", "workingHoursEnd": "18:00"}'::jsonb)
 WHERE id = :'T';
SELECT 'scheduling' AS chk, settings->'scheduling'->'assumeWorkingHoursWhenNoAvailability' AS assume_free,
       settings->'scheduling'->>'workingHoursStart' AS start, settings->'scheduling'->>'workingHoursEnd' AS "end"
  FROM tenants WHERE id = :'T';
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
