-- N-38 / N-39 (11 Dec): Solenis admin configuration.
--  Sources (Admin → Sources): add the channels Solenis actually receives CVs through (bulk upload, WhatsApp,
--  TalentBridge Partners), and replace the August "~40% / ~30% / ~10%" share guesses and developer wording with
--  plain descriptions. LinkedIn: the platform has no LinkedIn source; LinkedIn applications arrive through the
--  careers-site apply link (tracked as the LinkedIn channel on Publish to sources), so the Careers site note says so.
--  Applicability (Admin → Applicability): the two kinds the platform consumes today, by business unit.
--   Interview loop: India Commercial → Sales loop; GBS Hyderabad, Bengaluru GCC, India Operations → Default loop.
--   Scorecard (when a round pins none): GBS / GCC / Operations → Solenis functional assessment;
--   India Commercial → Solenis people competencies.
--  The other six kinds are reserved in the platform (no consumer yet) and can't be configured.
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-admin-config.sql
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set ADMIN 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;

-- ── Sources ──
INSERT INTO tenant_application_sources (tenant_id, source_enum, label, enabled, ingestion_mode, config, notes)
VALUES
  (:'T', 'bulk_upload', 'Bulk CV upload', true, 'manual', '{"configuredBy":"n39"}',
   'CVs uploaded by recruiters in bulk (PDF, DOCX or a zip) from a requisition''s Upload CVs.'),
  (:'T', 'whatsapp', 'WhatsApp', true, 'manual', '{"configuredBy":"n39"}',
   'Applications that arrive through the WhatsApp apply link shared from Publish to sources.'),
  (:'T', 'partner_adhoc', 'TalentBridge Partners', true, 'manual', '{"configuredBy":"n39"}',
   'Recruitment partner submitting candidates through the partner portal.')
ON CONFLICT (tenant_id, source_enum) DO UPDATE
  SET label = EXCLUDED.label, enabled = true, notes = EXCLUDED.notes, updated_at = now();

UPDATE tenant_application_sources SET notes = v.notes, updated_at = now()
  FROM (VALUES
    ('job_board',          'Naukri postings. Applications come in through the tracked apply link; automated Naukri ingestion is a separate connector piece of work.'),
    ('referral',           'Candidates referred by Solenis employees.'),
    ('career_site',        'The public apply form on the careers page. LinkedIn and Indeed applications also come in through this form via their tracked links (see Publish to sources).'),
    ('partner_empanelled', 'Empanelled agency (Hudson) submitting candidates through the partner portal.'),
    ('agency_search',      'Candidates a recruiter sourced directly; the recruiter records the source.'),
    ('talent_pool',        'Internal mobility: existing Solenis employees applying for another role.')
  ) AS v(src, notes)
 WHERE tenant_id = :'T' AND source_enum = v.src::application_source;

-- ── Applicability (interview loop + scorecard, by business unit) ──
INSERT INTO template_assignments (tenant_id, template_kind, name, template_id, priority, is_active, conditions, updated_by)
VALUES
  (:'T', 'interview_loop', 'India Commercial: sales loop', '92dde4a2-678d-49cd-9274-bb8c4a01c4d1', 10, true,
   '{"business_unit_id":["00000000-0000-4000-9000-010000000002"]}', :'ADMIN'),
  (:'T', 'interview_loop', 'GBS, GCC and Operations: default loop', '76a9590e-44fe-4fb9-b0d7-2592cfd6be61', 0, true,
   '{"business_unit_id":["00000000-0000-4000-9000-010000000001","00000000-0000-4000-8000-00000000a5b0","00000000-0000-4000-9000-010000000003"]}', :'ADMIN'),
  (:'T', 'scorecard', 'GBS, GCC and Operations: functional assessment', '00000000-0000-4000-9000-310000000002', 0, true,
   '{"business_unit_id":["00000000-0000-4000-9000-010000000001","00000000-0000-4000-8000-00000000a5b0","00000000-0000-4000-9000-010000000003"]}', :'ADMIN'),
  (:'T', 'scorecard', 'India Commercial: people competencies', '00000000-0000-4000-9000-310000000001', 10, true,
   '{"business_unit_id":["00000000-0000-4000-9000-010000000002"]}', :'ADMIN')
ON CONFLICT (tenant_id, template_kind, name) DO NOTHING;

SELECT 'sources' AS chk, source_enum, label, enabled, left(notes, 60) AS notes
  FROM tenant_application_sources WHERE tenant_id = :'T' ORDER BY source_enum;
SELECT 'applicability' AS chk, template_kind, name, priority FROM template_assignments WHERE tenant_id = :'T' ORDER BY 2, 4 DESC;
\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
