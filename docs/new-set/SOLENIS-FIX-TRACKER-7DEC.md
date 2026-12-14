# Solenis retest fixes: 7 Dec night, for the demo on 8 Dec

Source: HireOps_PoC_Defect_Tracker.xlsx and HireOps_PoC_Retest_Log_7th_Dec_2026.html (Sinchana, 7 Dec). 114 items: 11 S1, 57 S2, 46 S3.
Approach: tonight, fix what the admin walkthrough demo shows. Everything else is triaged at the bottom (fix later, config question, explain, or out of scope).

Status key: TODO · DOING · DONE (verified) · READY (prepared, needs you to run/push/deploy) · BLOCKED

## A. Blocking

| # | Item | Status | Notes |
|---|---|---|---|
| A1 | N-43 (S1) Partner portal doesn't load | DONE (verified) | Root cause: Vercel `solenis-partner-portal` had an out-of-date DATABASE_URL password (`password authentication failed for user "postgres"` in the server logs). The dashboard reads the DB directly, so every load failed. Also NEXT_PUBLIC_API_BASE_URL was missing `/trpc`, so in-browser calls such as the login check got 404. Fixed both variables (DATABASE_URL copied from the working Railway API value) and redeployed at ~21:35 IST. Verified as partner1: login check 200; Reqs, Submissions, Commercials and Submit load. The staff portal is unaffected (its DB connection works). |

## B. Data and config on the Solenis tenant (no deploy needed)

All of B is in one script, `docs/new-set/solenis-fixes-7dec.sql`: one transaction, dry-run tested at ~21:55 IST (every check passed).
**READY: the permission check blocked me from writing to the Solenis database, so you need to run it:**

```
! cd ~/Desktop/Workspace/hireops/docs/new-set && psql "$(railway variable list -p 3d34fa66-2bbb-491b-9ebe-2106e1055bf0 -e production -s api --json | python3 -c 'import json,sys; print(json.load(sys.stdin)["DATABASE_URL"].replace(":6543/",":5432/"))')" -X -v apply=1 -f solenis-fixes-7dec.sql | tail -40
```
It should end with `APPLIED`. Run it once (it's safe to re-run, but there's no need).

| # | Item | Status | What the script does |
|---|---|---|---|
| B1 | D-03 (S1) imported roles filed under Bengaluru | READY | 7 GBS roles → GBS India — Hyderabad; Territory Manager → new unit "India Commercial"; Plant Accountant → new unit "India Operations" (their Workday supervisory orgs). Also fixes the 112.5% Bengaluru headcount, the Workday handoff unit for future hires and the welcome-guide fallback |
| B1b | D-11 duplicate role names | READY | The August demo copies under Hyderabad are renamed "… (Aug 2026)" so the two can be told apart (needed for B1 too) |
| B2 | D-06 (S1) dev account test-fnd15b | READY | Membership suspended (drops out of panel pickers); recruiter of record → Recruiter 1, hiring manager → HM1 (AA III, Plant Accountant) / HM2 (the rest); history rows now show "Pilot data setup (MindsSparc)" instead of "test-fnd15b". Not rewritten: who imported, uploaded and approved (that's audit history) |
| B3b | D-05, second half: the same note in the JD summary (what the requisition page shows) | DONE (applied 7 Dec) | `solenis-fixes-7dec-b.sql`, dry-run tested: replaces 9 summaries with the "Team · Location · Workday requisition" line |
| B3 | D-05 import note in 9 JDs | DONE (applied 7 Dec) | Replaced with "Team: GBS India > Finance > Procure to Pay · Location: India - Hyderabad (GBS Hub) · Workday requisition JR-260452" (also removes the doubled title) |
| B4 | N-41 (S1) / N-12 gender question on the apply form | READY | Diversity self-ID collection switched off (out of POC scope: stays in Workday, agreed 3 Nov) |
| B5 | D-10 8 imported roles had no interview loop | READY | Copied the AP Analyst 3-round Solenis loop to all 8 |
| B6 | N-21 / D-32 no organisation-default welcome guide | READY | Published copy of the Hyderabad guide as the organisation default |
| B7 | N-19 "Test update: Pilot testing" | READY | Deleted |
| B8 | N-33 / N-32 approval policies | READY | Removed the 2 impossible-date policies; ended the "(demo)" and generic HR Head duplicates; renamed the two Solenis-named policies to say they're single-step HR Head with the multi-level chain on the roadmap (honest until multi-step routing is built) |
| B9 | N-23 Raghavendra Rao: no buddy or manager | READY | Manager = Hiring Manager 1, buddy = Panellist 1 |
| B11 | N-15 Aisha Rastogi's seeded scorecards copied and off-role | READY | Rewrote the two Round 1 scorecards with distinct, role-appropriate SAP plant-accounting strengths and concerns (one Yes, one No, as before) |
| B12 | Admin demo guide out of date (N-01, N-14, partner note) | DONE | `SOLENIS-ADMIN-DEMO-GUIDE.html` updated: admin lands on Home; overdue interviews explained correctly; "(Aug 2026)" roles explained; diversity collection off; Raghavendra's manager and buddy; partner-portal "intermittent" note removed. Assumes the B script has been run |
| B10 | N-22 / N-24 seed onboarding and offboarding dates | READY | Aditya, Kavya, Rahul Verma → in progress (start dates passed); Divya onboarding completed and resignation moved to 18 Nov (LWD 17 Jan 2027); Ananya Gupta's resignation moved after her July start |

| B3c | D-05, third copy: the requisition page renders ai_metadata.sections.summary | READY | `solenis-fixes-7dec-c.sql`, dry-run tested (0 notes left afterwards) |

## C. Code fixes — DEPLOYED 7 Dec ~23:55 IST

PR #34 merged (main f7dc67c); Railway api + workers on both projects SUCCESS; solenis-portal, solenis-partner-portal and hireops-portal Ready. Verified live as admin1 / hiringmanager1: band "₹6–9 LPA" (21 on the list, no raw INR); Amit Goyal's round "Sun, 15 Nov, 2026, 2:30 pm", panel "Panellist 1, Hiring Manager 1"; 0 "member, member" on Interviews; Shortlist shows "Scored · evidence pending" (54), not "Not screened yet"; scheduling presets typed to "30, 45, 60, 90" with no crash; hiring manager on /triage gets the role notice.

## C (original notes)

Branch `fix/solenis-retest-7dec`, commit `ad61243`, based on main `76cd086`. API and portal typechecks pass; lint is clean on the changed logic files; Prettier applied. **Not pushed, not deployed.** No migration needed.

| # | Item | Status | Fix |
|---|---|---|---|
| C1 | D-61 Interview scheduling page crashes while typing | READY | The input value was read inside the state updater, after React had cleared it. Fixed on all 6 inputs on that page |
| C2 | D-57 / D-58 Offer expiry and time to fill "saved" but reverted | READY | Not a server bug: each section on Policy parameters has its own Save button, and the tester saved only one section. Each section now says "Unsaved changes…", the page warns before leaving with unsaved edits, and the notice names the section ("Saved: Offers.") |
| C3 | D-37 / D-41 interview times in UTC (09:30 IST shown as 04:00) | READY | Candidate drawer, interview brief, session board and notes now show the viewer's local time ("Mon, 30 Nov 2026, 9:30 am") via one shared helper |
| C4 | D-29 / D-42 / N-04 panel shown as "member, member" / "Panellist" | READY | Root cause: database security on public.users lets a user read only their own row, so every colleague's name came back empty. Names are now resolved through the service connection, only for interviews the user can already see (5 places: interview cards, brief, decision summary, prior-round and HR-case feedback, assessment summary) |
| C5 | D-13 "Not screened yet" next to an AI score | READY | Shortlist chip says "Scored · evidence pending"; the evidence panel explains the score was calculated without the requirement-by-requirement check |
| C6 | D-04 pay band raw, inconsistent between list and detail | READY | Both show "₹6–9 LPA" |
| C7 | N-17 Workday hire event sent HireOps' own requisition id | READY | Sends the Workday JR number (e.g. JR-260452) when the requisition came from the Workday import |
| C8 | D-26 (S1) hiring manager can open Triage by URL and see every candidate | READY | The Triage page now requires the recruiter permission (candidates.triage), like the Candidates page. The API stays as is: its tests read it as a hiring manager by design. Scoping what a hiring manager can read is D-27, a role setting |
| C9 | Green badges and messages had no colour | READY | `status-success-*` doesn't exist in the theme; ~40 files now use `status-positive-*` |
| C10 | D-28 (S1) "Import as drafts" reloads without importing | DEFERRED | Investigated: not a form-submit bug (the button is type="button" with no surrounding form). The tester's console shows hydration errors (#418/#422/#425) on the Requisitions page, which make React re-render the page and drop the drawer's state. Needs a reproduction against a local build. Workaround for the demo: open the drawer to show it, don't import (as the admin guide already says) |

**To ship C:** push the branch, open a PR and merge it (the three Vercel portals auto-deploy from main, including the partner portal with its corrected variables). Then deploy the APIs from the clean `deploy` worktree:
```
cd ~/Desktop/Workspace/hireops-worktrees/deploy && git fetch origin && git checkout --detach origin/main && git log --oneline -1 && git status --short
railway up --service api --detach -p 3d34fa66-2bbb-491b-9ebe-2106e1055bf0 -e production
railway up --service workers --detach -p 3d34fa66-2bbb-491b-9ebe-2106e1055bf0 -e production
railway up --service api --detach -p ddd99c98-52c3-43f5-8c47-8a609856116d -e production
railway up --service workers --detach -p ddd99c98-52c3-43f5-8c47-8a609856116d -e production
```
`git log` must show the merge commit, and `git status` must print nothing, before the `railway up` commands.

## D. Triage of everything else

**Say it in the demo (honest product boundary, not a bug to hide):**
- N-32 (S1) multi-level approval chains: single-step HR Head today; multi-step routing is on the roadmap. The policies are now named that way (B8).
- D-22 / D-39 no knockout editor and no "diverse slate required" setting on a requisition: not built yet.
- N-38 most applicability kinds "(reserved)"; N-37 no legal entities or locations configured; N-34 no Solenis custom roles yet: configuration to do with Solenis.
- N-36 PII masking off, N-31 policy values at defaults, D-52 the "treat unset availability as free" switch: Solenis decisions, not defects.
- D-66 Tokyo region: the pilot instance runs in ap-northeast-1; production would run in an Indian region (Mumbai).

**High priority after the demo (real defects):**
- D-14 (S1) a public application was attached to the wrong existing candidate (dedup over-match): needs root cause.
- D-15 (S1) / D-20 / D-21 screening counts each must-have twice and quotes from the AI-rebuilt skills list; experience minimums aren't checked. Screening-quality work package.
- N-35 (S1) / N-26 82% of CV-parse calls failed: investigate (provider credits ran out on 17 Nov per memory, mid-batch); re-run parsing for affected CVs.
- D-68 (S1) 14 failed notifications: inspect the notification_outbox failures.
- D-28 (S1) import as drafts (C10).
- D-31 / D-45 / D-55 / D-56 / D-47 / N-15 assessment gates: Select allowed with no scorecards; an empty HR-round form saves as Proceed; a one-letter override reason is accepted; forced completion hides the missing lead.
- D-35 / D-36 / D-38 / D-34 / N-16 offers: no approval screen for the HR head; reopening an offer starts blank; Save draft creates new offers; the rationale ignores the offer amount; the approval column contradicts the verdict.
- D-43 / D-44 the hiring manager sees others' scorecards first, and can't open their own.
- D-27 / D-69 / N-34 role scoping (the hiring manager sees every requisition; a BU-scoped recruiter still sees all candidates).
- D-60 settings changes missing from the audit log; actors shown as "system".
- D-64 home page crashes for a custom role; D-65 a role change needs a reload; D-67 switching off the bulk upload module doesn't hide Upload CVs.
- D-12 C-000000 candidate IDs; D-18 experience years; N-05 location parse; D-16 / D-17 missing-info and source labels.
- D-42 / D-51 / D-48 / D-54 rescheduling and interview-state gaps; N-27 every application counted as an SLA breach (seeded stage dates); N-30 two acceptance-rate definitions.
- D-08 / N-42 apply page has no JD, a generic logo and a UK phone hint; N-40 job feed on the raw Railway domain.

**Small polish (S3):** D-02, D-07, D-09, D-19, D-23, D-24, D-25, D-46, D-49, D-50, D-53, D-59, D-62 (Active users tile), D-63, N-01 (guide wording), N-02, N-03, N-06, N-07 (model name visible), N-08, N-10, N-11, N-13, N-14, N-18, N-20, N-25, N-28, N-29, N-39, D-33 (diverse-slate tile wording).

---

# 8 Dec: Batch 1 (now) and Batch 2 (after the demo)

Status note (honest): on the night of 7 Dec, 29 of 114 items were fixed; the other 85 were deferred. Batch 1 picks the ones that break or mislead testers and are safe to fix in about 2 hours. Branch `fix/solenis-batch1`.

## Batch 1 · in progress
**WP1 assessment and interviews:** D-31 (warn + reason when no scorecards), D-47 (no duplicate decisions; shows immediately), D-45 (HR round needs a deliberate recommendation and notes), D-55 (override reason ≥15 chars), D-56 (forced completion shown with reason; count against full panel), N-04 (no backwards "Advance to HR round"), D-48 (rejection closes open interviews), D-50 ("Withdraw time options" label), panel pages relabelled with a pointer to Interviews.
**WP2 offers, reports, labels:** N-30 (one acceptance-rate definition everywhere), D-38/D-36 (Save draft updates the draft; reopening loads it; Extend explains approval), D-34 (rationale mentions the offer amount vs band), N-16 (approval column follows the band), D-62 (Active users count), D-33 (slate tile wording), N-25 (all funnel bars labelled; "AI cost"), N-07 (no internal model names in client UI).
**WP3 apply page, candidates, requisitions:** D-14 (S1: application attached to the wrong candidate; root cause + fix), D-08/N-42/D-09 (apply page shows JD, location, tenant logo, Indian phone example, proper tab title), D-12 (distinct candidate IDs), D-17 (one source label), N-02 (Live/Posted), D-02 ("New requisition" hidden when not allowed), D-07/D-23 (readable competencies; scorecard shown), N-03 (Indian date format), N-06 (no database column names).
**Data (`solenis-batch1-data.sql`, dry-run tested):** N-14/D-48 close 24 stale demo interview rounds and Jyothi's round; D-66 region metadata corrected to ap-southeast-1 (Singapore, the real database region; was wrongly recorded as Tokyo).

## Batch 2 · after the demo
Screening quality D-15 / D-20 / D-21 (doubled must-haves, rebuilt quotes, experience minimums) · N-35 CV-parse failures (re-run parsing) · D-18 experience years · N-05 location parsing · D-35 offer approval screen for the HR head · D-28 Import as drafts · D-27 / D-69 / N-34 role scoping · D-22 / D-39 knockouts and diverse-slate editors · D-43 / D-44 hiring-manager scorecards · D-42 / D-51 rescheduling and panel swap · D-40 interview prep ignores parsed skills · D-60 audit log for settings · D-64 custom-role home crash · D-65 role change needs reload · D-67 module switch · D-24 / D-25 / D-46 / D-49 / D-53 triage and interview list usability · N-18 stale watchlist rows · N-27 SLA breach counts · N-28 / N-29 report hygiene · N-32 multi-step approvals · N-38 applicability kinds · N-39 / N-40 sources and job feed domain · D-16 Portfolio missing-info · D-59 / D-63 admin navigation · N-08 / N-10 / N-11 / N-13 / N-20 polish.

## Batch 2 progress (8 Dec, after the demo)

| Package | Items | PR | Live | Verified |
|---|---|---|---|---|
| Screening quality | D-15, D-18, D-20, D-21, N-35 | #37 | both projects | Re-screen of 461 jobs complete. Amit Goyal 8 criteria (was 21/21), 7.2 yrs; Nagaraj Hegde 1.8 yrs, "At least 2 years AP" = partially met |
| Offers | D-34, D-35, D-36, D-38, N-16 | #38 | both projects | Browser: Offer approvals page lists Ruth Pereira ₹10 L (+11.1%); composer reloads the saved draft (₹7 L, Hyderabad, 11 Jan 2027). Not clicked: Approve/Reject, Extend error, D-34 rationale (tester data left untouched) |
| Workday re-import | D-28 | #38 | both projects | Not browser-tested (would create a real requisition); for testers to retest |

Data scripts applied: solenis-jd-musthaves.sql, solenis-years-backfill.sql, solenis-rescore-outage.sql, solenis-requeue-credit-failures.sql.
Applied 8 Dec: solenis-duplicate-drafts.sql (cancelled Ruth's 5 stale drafts + the stale ₹10 L approval request).
Note: Aditya Menon / Rahul Verma show "Approval needed" correctly: Aug seed offers accepted at ₹42 L vs ₹38 L band max with no approval.
| HM scorecards + scoping | D-27, D-43, D-44, D-69 | #39 | both projects | Admin pages load (admin sees everything by design). HM scoping (HM1 3 reqs, HM2 6) needs a hiring-manager login to confirm |
| Screening rules + rescheduling | D-22, D-39, D-42, D-51 | branch fix/solenis-batch2-rules (9e1795b) | not yet | typecheck + 385 permission tests |
| (update) Screening rules + rescheduling | D-22, D-39, D-42, D-51 | #40 | both projects | deployed; not browser-tested |
| Admin + polish | D-16, D-48, D-60, D-64, D-65, D-67 | branch fix/solenis-batch2-admin (4008826) | not yet | api + portal typecheck |

Still open in Batch 2: D-12 (candidate IDs), N-05 (location parse), D-40 (interview prep ignores parsed skills), D-24 (bulk advance per-row result), D-25 (hot zone filter/overdue), N-18, N-27, N-28/29, N-32, N-38, N-39/40. Known gap: 2,281 of 2,416 row-change audit entries since 20 Nov have no actor (shown as "system"); config changes now carry the actor.
| (update) Admin + polish | D-16, D-48, D-60, D-64, D-65, D-67 | #41 | both projects | deployed; not browser-tested |
| AI prep + CV location | D-40, N-05 | branch fix/solenis-batch2-evidence (de6398c) | not yet | api typecheck; data: solenis-location-backfill.sql (dry-run: 464/564 apps get a location, Nagaraj = "Hubballi, Karnataka") |
| (update) AI prep + CV location | D-40, N-05 | #42 | both projects | deployed; location backfill pending the user |
| Distinct IDs | D-12 | branch fix/solenis-batch2-ids (260316d) | not yet | api + portal typecheck; md5 codes distinct for 553/553 candidates, 30/30 reqs |
| (update) Distinct IDs | D-12 | #43 | both projects | deployed |

## 10 Dec, urgent before full testing (11 Dec)
| Issue | PR | Live | Verified |
|---|---|---|---|
| Word CVs: View CV only offered Download | #44 | both | Browser: Akshay Kulkarni's .docx renders in the viewer |
| Upload CVs hidden on drafts with no reason | #44 | both | 42 Workday-imported drafts opened to posted (solenis-open-imported-reqs.sql, user ran); drafts now show a disabled button + reason |
| "Choose files" picked nothing (drag-drop worked) | #45 | both | root cause: FileList read after input reset; not browser-retested |
| No next step after upload; Recent uploads stuck "in progress" | #45 | both | "View candidates for this role" link added |
| AP "Screening 389 of 391" frozen | #45 | both | 2 jobs orphaned by the 8 Dec deploy; worker now reclaims >15 min claims. Data: queue now 464 completed, 0 processing |
| CV downloads all named cv.docx | #45 | both | now "<Candidate> - CV.docx" |
Location backfill applied (464/564 apps). Follow-up: same orphaned-claim pattern in agent-run, dispatcher, transcript, workday-simulation drains.

## Batch 2, 11 Dec (branch fix/solenis-batch2-triage, not yet pushed)
| Item | Fix | Commit |
|---|---|---|
| Worker recovery | agent runs + Workday sync reclaim jobs abandoned by a restart (email/transcripts already did) | 982f675 |
| D-24 | bulk Advance/Move confirm first; result lists each move (from → to) | 7ee113d |
| D-25 | triage requisition filter populated; hot-zone cards show job + time past SLA | 7ee113d |
| N-28 | days open never negative | 2ae74bc |
| N-29 | interview rounds grouped ignoring case / trailing "round" | 2ae74bc |
| N-18 | watchlist drops hires >30 days past joining (Raghavendra's owner already fixed in Batch 1) | 3f611f2 |
| N-27 | not a bug: data is genuinely weeks past the 48/72/120 h SLAs; new uploads show within SLA | — |

Needs a decision, not code: N-32 multi-level approval chains (feature build), N-38 applicability rules (config), N-39 sources list/notes (config), N-40 job-feed URL on the raw Railway domain (needs a custom domain, e.g. api.hireops-ai.com, on the Solenis API).
| (update) Batch 2 triage | D-24, D-25, N-18, N-28, N-29, worker recovery | #46 | both projects | deployed |

11 Dec: N-38 / N-39 applied (solenis-admin-config.sql): 9 sources configured (bulk upload, WhatsApp, TalentBridge added; notes rewritten), 4 applicability rules (interview loop + scorecard by business unit). N-32 ON HOLD (user). N-40 deferred (user).

## 13 Dec — Solenis UI & performance feedback (Lakshmi / Novi)
| Item | Fix | PR | Live | Verified |
|---|---|---|---|---|
| Slow pages | API + workers moved to Railway **Singapore** (was us-west2); both Solenis Vercel portals' functions → **sin1**; tenant context set in 1 statement instead of 8 | settings + #48 | yes | DB round trip 176 ms → 3 ms; Requisitions 9.3 s → 0.4 s, Candidates 0.5 s, Interviews/Panel setup 0.3 s |
| No requisition ID filter / JR search | One Requisition ID = Workday ID token (JR-…, R00…) else REQ-XXXXXX; shown on Requisitions table + cards, requisition page, Candidates groups/picker, Panel setup; Candidates search matches it | #48, #49, #50 | yes | browser: JR-260452 → 391 candidates |
| Triage vs Candidates | Candidates is the single view; "Past SLA only" filter; /triage redirects to /candidates?view=sla | #48 | yes | browser |
| Advance skips Round 1 | Row Advance on shortlisted → "Schedule" (opens panel with form on next unheld round); panel Advance uses real next stage (was always Recruiter review); API refuses forward move into interview stage with no round booked | #50 | yes | typecheck; not clicked through |
| Duplicate Workday reqs | importer matches on ID token; 4 duplicates cancelled (solenis-dup-workday-reqs.sql) | #50 + script | yes | DB: 52 unique active IDs |
| Panel setup search | search box + requisition ID on cards | #51 | yes | browser |
| Lead panellist not removable | "No lead" option; removing lead from panel clears it | #51 | yes | typecheck |
| One inbox for all emails | redirect tags hireops.poc@gmail.com: +candidates / +staff / +partners | #51 | yes | 6 unit tests |
| Scheduling defaults | unset availability = busy; hours 09:00–18:00 (solenis-scheduling-defaults.sql) | data | yes | DB verified |
| Terminology | Requisition approvals, Job descriptions, "JD" spelled out, "Untitled role" | #52 | yes | browser (menu) |
| Admin menu overwhelming | collapsible groups; Recruiting/Requisitions/Interview panel open by default, rest collapsed; remembered per browser | #52 | yes | browser |
| Schedule form closed once | not reproduced | — | — | need steps |

Note: only 8 panellists have published availability; with the new default, slot finding needs every panellist on the interview to have set availability.
| Triage as work queue (user decision, option B) | /triage is its own screen again: tabs Awaiting decision / Past SLA / New applications with counts; rows show candidate ID, requisition ID + role, stage, AI score, time past SLA, View · Advance/Schedule · Reject; requisition filter + search. Candidates stays the full list | #54 | yes | browser: Awaiting decision 11, Past SLA 539, New 498; rows + actions render |

## 13 Dec (evening) — Novi retest list + follow-ups
| # | Item | Fix | PR | Live | Verified |
|---|---|---|---|---|---|
| 1 | Booked 10:00 AM saved as 10:00 PM | datetime box (hidden AM/PM) → date picker + time list "10:00 AM"; out-of-hours warning | #56 | yes | browser (Preeti Iyer's reschedule form shows 10:00 PM + warning). Preeti's R1 (21 Dec 22:00) still to be rebooked by the team |
| 2 | No emails | +candidates/+staff addresses were rejected by Resend sandbox (403, only the account's exact address allowed). Back to exact address; Candidate/Staff/Partner is a subject tag | #56 + solenis-stage-and-email-fix.sql | yes | DB: 11 of 11 emails today sent |
| 3 | Picking a slot doesn't fill date/time | slot pick fills the form | #56 | yes | typecheck only |
| 4 | Slots don't refresh | re-run on round/duration/panel change | #56 | yes | typecheck only |
| 5 | 6 AP candidates booked but Shortlisted | data: from my 8 Dec seed script (no stage sync) → Panel interview | script | yes | DB |
| 6 | Anika Raghavan at Recruiter review | data: booked, then the old panel Advance (fixed #50) moved her back → Panel interview | script | yes | DB |
| — | Missing info hangs | page rendered every row (9 MB HTML); now 50 per page with Previous/Next | fix/missing-info-paging (8ef9781) | pending push | typecheck |

Resend is in sandbox: it can only deliver to hireops.poc@gmail.com. Real recipients need the domain verified (DNS) in Resend.
Recommended test data for Novi: JR-260452 Accounts Payable Analyst (391 candidates, comp band, HM1, 1-round plan); panellists with availability: Hiring Manager 1/2, Panellist 1/2, Maneesh Gupta, Raghu Mehra, Seshu Kumar M, Suman Lakkimsetty.
| — | Old / empty requisitions cluttering lists | 39 requisitions with no rounds, no band and no candidates cancelled (solenis-cancel-empty-reqs.sql); "(Aug 2026)" copies kept (user decision A(a)) | script | yes | DB: 16 posted left |

## 14 Dec — Sinchana retest
| # | Item | Cause | Fix | Branch |
|---|---|---|---|---|
| 1 | Ritika's pick link "no longer available" while HireOps shows her waiting | Two offers a minute apart (top 5, then 3 picked); both emails had failed (403) and the 13 Dec re-queue re-sent BOTH — she opened the stale 5-time one | dispatcher skips slot-offer emails whose offer is no longer open; a replaced link now says "use the most recent email". Ritika's 3-time link (current offer) works | fix/sinchana-retest |
| 2 | Email lists 5 times when 3 were offered | same — that was the stale first offer's email | same | fix/sinchana-retest |
| 3 | Slots don't refresh on duration change | client effect unreliable | slot search is a live query: after the first Find, round/duration/panel changes re-run it | fix/sinchana-retest |
| 4 | Invite shows UTC, "Hiring Manager Round round" | recruiter Book path formatted in UTC; templates append "round" | tenant time zone, "Mon, 21 Dec 2026, 10:00 AM IST" (all interview emails); trailing "round" dropped from the name before templating | fix/sinchana-retest |
