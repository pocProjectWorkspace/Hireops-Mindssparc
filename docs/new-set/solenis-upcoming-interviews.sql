-- 7 upcoming first-round interviews (9–14 Dec 2026, IST, working days) on Accounts Payable Analyst (JR-260452),
-- so Solenis testers have live interviews to work with (scorecards, rescheduling, decisions).
-- Usage: psql "$DB" -X -v apply=0|1 -f solenis-upcoming-interviews.sql   (re-runnable: skips anyone who already has an active round 1)
\set ON_ERROR_STOP on
\set T '98481ea5-59e8-43fa-a6d0-75154ff82457'
\set REQ '485060ab-7510-4e4f-bfe1-b169d4135204'
\set REC '900788f4-0b36-4107-824a-475ff4a8b384'
\set HM1 '1a4a6149-d1a9-44d8-87eb-6f09dc466fb4'
\set P1 '1a8497eb-88b9-4c08-bc90-9c1e4645b840'
\set P2 '0fdaed5e-f3cd-4f43-812e-fb940d248fd9'
\set ADM 'd429db86-735f-4696-8efd-c14de62f1abd'
BEGIN;

CREATE TEMP TABLE plan (app uuid, start_ist timestamp, panel uuid[], lead uuid, confirmed boolean) ON COMMIT DROP;
INSERT INTO plan VALUES
  ('3cc06ec8-fe37-462a-bede-46a9c90ac660', '2026-12-09 10:00', ARRAY[:'HM1', :'P1']::uuid[],  :'HM1', true),   -- Ashish Singh
  ('57284a78-a9e8-4cc4-ae74-924eb4e47de2', '2026-12-09 14:30', ARRAY[:'HM1', :'ADM']::uuid[], :'HM1', true),   -- Chethan Kulkarni (admin1 on panel)
  ('cabbbc6e-9981-42d3-b1d2-624d0169ffa1', '2026-12-10 11:00', ARRAY[:'HM1', :'P2']::uuid[],  :'HM1', false),  -- Ketaki Pawar
  ('b3150137-f827-42ab-9ff9-ef38b8612182', '2026-12-10 15:00', ARRAY[:'HM1', :'P1']::uuid[],  :'HM1', true),   -- Phani Kumar Muppala
  ('f1aeffb0-d8bf-4dca-b0a8-3e620e407cf3', '2026-12-11 10:30', ARRAY[:'ADM', :'P2']::uuid[],  :'ADM', false),  -- Pavani Kondapalli (admin1 leads)
  ('5f6c2cb4-6806-4bdc-ace0-f89aae8413ca', '2026-12-11 16:00', ARRAY[:'HM1', :'P1', :'P2']::uuid[], :'HM1', true), -- Praveen Vemula
  ('8570173d-4ee8-4cb4-b9cd-6aca30bc22be', '2026-12-14 11:30', ARRAY[:'HM1', :'P2']::uuid[],  :'HM1', false); -- Mrunal Jadhav

-- drop anyone who already has an active round 1 (keeps the script re-runnable)
DELETE FROM plan pl USING interviews i
 WHERE i.tenant_id = :'T' AND i.application_id = pl.app AND i.round_number = 1 AND i.status <> 'cancelled';

-- candidates in Recruiter review move to Shortlisted (as the recruiter would before scheduling)
INSERT INTO application_state_transitions (id, tenant_id, application_id, from_stage, to_stage, transitioned_at, actor_membership_id, reason, metadata)
SELECT gen_random_uuid(), :'T', a.id, a.current_stage, 'shortlisted', now(), :'REC', 'Shortlisted for the hiring manager round',
       '{"source":"pilot_test_setup"}'::jsonb
  FROM applications a JOIN plan pl ON pl.app = a.id
 WHERE a.current_stage = 'recruiter_review';
UPDATE applications a SET current_stage = 'shortlisted', stage_entered_at = now(), updated_at = now()
  FROM plan pl WHERE pl.app = a.id AND a.current_stage = 'recruiter_review';

-- the interviews: Round 1 · Hiring Manager Round, 60 min video, Solenis functional scorecard
CREATE TEMP TABLE made (id uuid, app uuid) ON COMMIT DROP;
WITH ins AS (
  INSERT INTO interviews (id, tenant_id, application_id, requisition_id, round_number, round_name, status,
                          scheduled_start, scheduled_end, duration_minutes, mode, meeting_url,
                          candidate_confirmed_at, created_by_membership_id, scorecard_template)
  SELECT gen_random_uuid(), :'T', pl.app, :'REQ', 1, 'Hiring Manager Round', 'scheduled',
         pl.start_ist AT TIME ZONE 'Asia/Kolkata', (pl.start_ist + interval '60 minutes') AT TIME ZONE 'Asia/Kolkata', 60, 'video',
         'https://teams.microsoft.com/l/meetup-join/hireops-pilot-test',
         CASE WHEN pl.confirmed THEN now() END, :'REC', 'solenis_functional'
    FROM plan pl
  RETURNING id, application_id
)
INSERT INTO made SELECT id, application_id FROM ins;

INSERT INTO interview_panelists (id, tenant_id, interview_id, membership_id, is_lead)
SELECT gen_random_uuid(), :'T', m.id, member, member = pl.lead
  FROM made m JOIN plan pl ON pl.app = m.app, unnest(pl.panel) AS member;

SELECT 'created' AS chk, p.full_name, to_char(i.scheduled_start AT TIME ZONE 'Asia/Kolkata', 'Dy DD Mon HH24:MI') AS ist,
       (SELECT string_agg(u.display_name || CASE WHEN ip.is_lead THEN ' (lead)' ELSE '' END, ', ')
          FROM interview_panelists ip JOIN tenant_user_memberships tm ON tm.id = ip.membership_id
          JOIN public.users u ON u.id = tm.user_id WHERE ip.interview_id = i.id) AS panel,
       CASE WHEN i.candidate_confirmed_at IS NOT NULL THEN 'confirmed' ELSE 'awaiting confirmation' END AS conf
  FROM made m JOIN interviews i ON i.id = m.id JOIN applications a ON a.id = i.application_id
  JOIN candidates c ON c.id = a.candidate_id JOIN persons p ON p.id = c.person_id
 ORDER BY i.scheduled_start;

\if :apply
COMMIT;
\echo 'APPLIED'
\else
ROLLBACK;
\echo 'DRY RUN, rolled back'
\endif
