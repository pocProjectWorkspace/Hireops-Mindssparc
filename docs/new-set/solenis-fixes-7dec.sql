-- Solenis tenant data/config fixes for the 8 Dec demo (from Sinchana's 7 Dec retest).
-- Usage:  psql "$DB" -X -v apply=0 -f solenis-fixes-7dec.sql   (dry run: shows results, rolls back)
--         psql "$DB" -X -v apply=1 -f solenis-fixes-7dec.sql   (commits)
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
BEGIN;

-- ── B1 · D-03 business units ─────────────────────────────────────────────
-- Workday supervisory orgs: GBS India > … → GBS India — Hyderabad;
-- India Commercial (Territory Manager) and India Operations (Plant Accountant) get their own units.
INSERT INTO business_units (id, tenant_id, name, slug, created_at, updated_at, is_archived)
VALUES ('00000000-0000-4000-9000-010000000002', :'T', 'India Commercial', 'india-commercial', now(), now(), false),
       ('00000000-0000-4000-9000-010000000003', :'T', 'India Operations', 'india-operations', now(), now(), false)
ON CONFLICT (id) DO NOTHING;

-- D-11: the August demo copies under Hyderabad share titles with the imported roles; label them so
-- the two can be told apart (and so the move below doesn't collide on the unique active-title index).
UPDATE positions SET title = title || ' (Aug 2026)', updated_at = now()
 WHERE tenant_id = :'T' AND id IN ('00000000-0000-4000-9000-100000000001','00000000-0000-4000-9000-100000000004',
   '00000000-0000-4000-9000-100000000006','00000000-0000-4000-9000-100000000007','00000000-0000-4000-9000-100000000008')
   AND title NOT LIKE '%(Aug 2026)';
UPDATE positions SET business_unit_id = '00000000-0000-4000-9000-010000000001', updated_at = now()
 WHERE tenant_id = :'T' AND id IN ('77eab4df-d28f-4e4b-85d5-65236b2c4091','f1f22d84-5ff1-4381-bb4f-1819e4dbdcbf',
   'b0400ca8-1714-4c7f-9a39-832cf7617c33','abbaab2b-6372-4a89-b417-39ea82df4136','1cd02076-18c4-4d48-b22f-33542611478b',
   'f139e42c-fa5e-47b2-98a1-1184c5563112','bb068959-a9c9-4579-a6ea-ac45c04d144d');
UPDATE positions SET business_unit_id = '00000000-0000-4000-9000-010000000002', updated_at = now()
 WHERE tenant_id = :'T' AND id = 'd1df2131-7dab-44f5-a011-74ac7f6bbc8f';   -- Territory Manager
UPDATE positions SET business_unit_id = '00000000-0000-4000-9000-010000000003', updated_at = now()
 WHERE tenant_id = :'T' AND id = '8703440d-6d42-4166-b8fa-78ca63fa888e';   -- Plant Accountant

-- ── B2 · D-06 dev account: hand over ownership, label history honestly, suspend ──
-- recruiter of record → recruiter1; hiring manager → HM1 (finance roles) / HM2 (IT & transformation)
UPDATE requisitions SET primary_recruiter_id = '900788f4-0b36-4107-824a-475ff4a8b384', updated_at = now()
 WHERE tenant_id = :'T' AND primary_recruiter_id = 'fd545754-c9d5-4d43-8647-deb045979bd8';
UPDATE requisitions r SET hiring_manager_id = CASE WHEN p.title IN ('Accounting Assistant III','Plant Accountant - Manufacturing')
         THEN '1a4a6149-d1a9-44d8-87eb-6f09dc466fb4'::uuid ELSE '40e2d916-7883-4b90-a9bb-6d20d1177e5b'::uuid END,
       updated_at = now()
  FROM positions p
 WHERE p.id = r.position_id AND r.tenant_id = :'T' AND r.hiring_manager_id = 'fd545754-c9d5-4d43-8647-deb045979bd8';
UPDATE positions SET hiring_manager_id = CASE WHEN title IN ('Accounting Assistant III','Plant Accountant - Manufacturing')
         THEN '1a4a6149-d1a9-44d8-87eb-6f09dc466fb4'::uuid ELSE '40e2d916-7883-4b90-a9bb-6d20d1177e5b'::uuid END,
       updated_at = now()
 WHERE tenant_id = :'T' AND hiring_manager_id = 'fd545754-c9d5-4d43-8647-deb045979bd8';
-- history rows (imports, uploads, approvals) keep the actor but show a readable name instead of "test-fnd15b"
INSERT INTO public.users (id, display_name, created_at, updated_at)
VALUES ('d9331a84-f0cf-468d-9721-d51eba29b1a0', 'Pilot data setup (MindsSparc)', now(), now())
ON CONFLICT (id) DO UPDATE SET display_name = EXCLUDED.display_name, updated_at = now();
UPDATE tenant_user_memberships SET status = 'suspended', updated_at = now()
 WHERE tenant_id = :'T' AND id = 'fd545754-c9d5-4d43-8647-deb045979bd8';

-- ── B3 · D-05 import note in the JDs → a clean "team · location" line ──────
UPDATE jd_versions
   SET jd_text = regexp_replace(jd_text,
         '\n\n[^\n]*? \([^\n]*?\) in ([^\n]+?), (India - [^\n]+?)\. Imported from the Workday export "requisitions\.csv", Workday requisition (JR-\d+) — review and edit before submitting\.',
         E'\n\nTeam: \\1 · Location: \\2 · Workday requisition \\3'),
       updated_at = now()
 WHERE tenant_id = :'T' AND jd_text LIKE '%review and edit before submitting.%';

-- ── B4 · N-41 / N-12 stop collecting gender self-identification (out of POC scope) ──
UPDATE tenants SET settings = jsonb_set(settings, '{diversitySlate,enabled}', 'false'::jsonb)
 WHERE id = :'T';

-- ── B5 · D-10 give the 8 imported roles without rounds the standard Solenis loop ──
INSERT INTO interview_plans (id, tenant_id, requisition_id, round_number, round_name, duration_minutes, mode,
                             scorecard_template, competency_focus, default_panel_membership_ids, panel_pool_id, created_at, updated_at)
SELECT gen_random_uuid(), :'T', r.id, p.round_number, p.round_name, p.duration_minutes, p.mode,
       p.scorecard_template, p.competency_focus, p.default_panel_membership_ids, p.panel_pool_id, now(), now()
  FROM requisitions r
  CROSS JOIN interview_plans p
 WHERE r.tenant_id = :'T'
   AND r.id IN ('dbe9e6ad-a3fd-49bf-8afb-526b54172ea7','7b8f12d7-c92f-4c6a-80ff-771abe5edf82','07846776-bea5-43f3-bdd6-f0317d30264c',
                '4a722b8b-b3be-4fcf-b5d7-2278b845ece9','a609a681-cce3-4ac6-872c-eaf9ac74b4a0','721193a2-5fc0-4ef2-a826-810ce9d14bc8',
                'e7bdd1e5-c395-4f64-80a9-747840ff74a9','6e357c2c-fe3d-4cba-b19e-6450d6ea3bb6')
   AND p.requisition_id = '485060ab-7510-4e4f-bfe1-b169d4135204'
   AND NOT EXISTS (SELECT 1 FROM interview_plans x WHERE x.requisition_id = r.id);

-- ── B6 · N-21 / D-32 organisation-default welcome guide (copy of the published Hyderabad guide) ──
INSERT INTO welcome_guide_sources (id, tenant_id, business_unit_id, overview, leaders, culture, first_week, links,
                                   updated_by_membership_id, created_at, updated_at)
SELECT gen_random_uuid(), tenant_id, NULL, overview, leaders, culture, first_week, links,
       'd429db86-735f-4696-8efd-c14de62f1abd', now(), now()
  FROM welcome_guide_sources
 WHERE tenant_id = :'T' AND business_unit_id = '00000000-0000-4000-9000-010000000001'
   AND NOT EXISTS (SELECT 1 FROM welcome_guide_sources WHERE tenant_id = :'T' AND business_unit_id IS NULL);
INSERT INTO welcome_guides (id, tenant_id, business_unit_id, version, status, content, grounding_report, source_snapshot,
                            model, prompt_version, generated_by_membership_id, published_at, published_by_membership_id, created_at, updated_at)
SELECT gen_random_uuid(), tenant_id, NULL, 1, 'published', content, grounding_report, source_snapshot,
       model, prompt_version, 'd429db86-735f-4696-8efd-c14de62f1abd', now(), 'd429db86-735f-4696-8efd-c14de62f1abd', now(), now()
  FROM welcome_guides
 WHERE id = 'ea8a98c9-0fa9-45a4-975e-3c5c089306c6'
   AND NOT EXISTS (SELECT 1 FROM welcome_guides WHERE tenant_id = :'T' AND business_unit_id IS NULL);

-- ── B7 · N-19 leftover test company update ──────────────────────────────
DELETE FROM pre_joining_company_updates WHERE tenant_id = :'T' AND id = '97e2036f-c4d0-4755-af6e-47fb91b307b9';

-- ── B8 · N-33 / N-32 approval routing: one active policy each, honest names, no impossible dates ──
DELETE FROM approval_matrices WHERE tenant_id = :'T'
   AND id IN ('00000000-0000-4000-8000-000000001302','00000000-0000-4000-8000-000000001304')
   AND NOT EXISTS (SELECT 1 FROM approval_chains c WHERE c.matrix_id = approval_matrices.id);
UPDATE approval_matrices SET effective_to = '2026-07-31', updated_at = now()
 WHERE tenant_id = :'T' AND id IN ('00000000-0000-4000-8000-000000001301','00000000-0000-4000-8000-00000000a5e1',
                                   '00000000-0000-4000-8000-000000001303');
UPDATE approval_matrices SET name = 'Requisition approval — HR Head (multi-level Solenis chain: roadmap)', updated_at = now()
 WHERE tenant_id = :'T' AND id = '00000000-0000-4000-9000-300000000001';
UPDATE approval_matrices SET name = 'Offer approval (out of band) — HR Head (multi-level Solenis chain: roadmap)', updated_at = now()
 WHERE tenant_id = :'T' AND id = '00000000-0000-4000-9000-300000000002';

-- ── B9 · N-23 Raghavendra Rao: manager + buddy ──────────────────────────
UPDATE onboarding_cases SET manager_membership_id = '1a4a6149-d1a9-44d8-87eb-6f09dc466fb4',   -- Hiring Manager 1
                            buddy_membership_id   = '1a8497eb-88b9-4c08-bc90-9c1e4645b840',   -- Panellist 1
                            updated_at = now()
 WHERE tenant_id = :'T' AND id = '802500d3-c741-4257-bcdb-dbd413c593fb';

-- ── B10 · N-22 / N-24 seed onboarding & offboarding dates that contradict each other ──
UPDATE onboarding_cases SET status = 'in_progress', actual_start_date = expected_start_date, updated_at = now()
 WHERE tenant_id = :'T' AND id IN ('00000000-0000-4000-8000-00000000a561','00000000-0000-4000-8000-00000000a562',
                                   '00000000-0000-4000-8000-00000000a563');
UPDATE onboarding_cases SET status = 'completed', updated_at = now()
 WHERE tenant_id = :'T' AND id = '00000000-0000-4000-8000-00000000a564';            -- Divya joined in Aug, resigned later
UPDATE offboarding_cases SET notice_start_date = '2026-11-18', last_working_day = '2027-01-17', updated_at = now()
 WHERE tenant_id = :'T' AND id = '00000000-0000-4000-8000-00000000a801';            -- Divya: notice after joining
UPDATE offboarding_cases SET notice_start_date = '2026-09-14', last_working_day = '2026-11-13', updated_at = now()
 WHERE tenant_id = :'T' AND id = '00000000-0000-4000-8000-00000000a802';            -- Ananya Gupta: after her July start

-- ── B11 · N-15 Aisha Rastogi (the guide's live-decision record): seeded scorecards were copied and off-role ──
UPDATE interview_feedback
   SET strengths = 'Hands-on SAP FI/CO plant accounting: walked through inventory valuation and month-end variance analysis clearly.',
       concerns  = 'Limited exposure to standard costing roll-ups; would need support on cost-centre planning in the first quarter.',
       updated_at = now()
 WHERE id = '0000ad00-0000-4000-8000-070000000026';   -- the "Yes"
UPDATE interview_feedback
   SET strengths = 'Knows the SAP FI/CO transaction set and explains reconciliations in a structured way.',
       concerns  = 'Could not explain how plant-level GR/IR differences were investigated, and was unsure of the period-close controls; below the bar for a plant accountant.',
       updated_at = now()
 WHERE id = '0000ad00-0000-4000-8000-070000000027';   -- the "No"

-- ── checks ──────────────────────────────────────────────────────────────
SELECT 'bu' AS chk, bu.name, count(*) FROM requisitions r JOIN positions p ON p.id = r.position_id
  JOIN business_units bu ON bu.id = p.business_unit_id WHERE r.tenant_id = :'T' AND r.status <> 'cancelled' GROUP BY 2 ORDER BY 2;
SELECT 'dev-refs-owner' AS chk, count(*) FROM requisitions WHERE tenant_id = :'T'
   AND 'fd545754-c9d5-4d43-8647-deb045979bd8' IN (primary_recruiter_id, hiring_manager_id);
SELECT 'jd-notes-left' AS chk, count(*) FROM jd_versions WHERE tenant_id = :'T' AND jd_text LIKE '%review and edit before submitting%';
SELECT 'jd-sample' AS chk, substr(jd_text, 1, 220) FROM jd_versions WHERE id = 'ec3d740e-8b98-4dee-8892-c39c00eff18e';
SELECT 'loops' AS chk, count(DISTINCT requisition_id) FROM interview_plans WHERE tenant_id = :'T';
SELECT 'diversity' AS chk, settings->'diversitySlate'->'enabled' FROM tenants WHERE id = :'T';
SELECT 'org-guide' AS chk, count(*) FROM welcome_guides WHERE tenant_id = :'T' AND business_unit_id IS NULL AND status = 'published';
SELECT 'active-policies' AS chk, subject_type, name FROM approval_matrices WHERE tenant_id = :'T'
   AND effective_from <= now() AND (effective_to IS NULL OR effective_to > now()) ORDER BY 2;

\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
