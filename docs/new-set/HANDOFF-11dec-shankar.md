# HireOps handover — 11 Dec 2026 (for Shankar's Claude Code session)

> **How to use this file.** Paste the line below as the very first prompt in a new Claude Code session, opened at the root of a fresh clone of `pocProjectWorkspace/Hireops-Mindssparc`:
>
> *"Read `docs/new-set/HANDOFF-11dec-shankar.md`, `CLAUDE.md` and `docs/new-set/SOLENIS-FIX-TRACKER-7DEC.md` in full. You are taking over HireOps for 7–8 days while the owner is away. Confirm back to me: what is live, what is open, how a change goes from branch to Solenis, and the rules you must not break. Don't change anything yet."*

Everything below is written for that Claude session and for Shankar. It contains **no secrets** — the repo is public. Logins, database URLs and API keys live in Railway / Vercel / the database, and the owner hands over access separately.

---

## 1. What HireOps is, and who is using it right now

HireOps is MindsSparc's multi-tenant hiring platform (ATS): requisitions → CVs → AI screening (evidence, not just a score) → interviews and scorecards → offers → pre-joining → onboarding. pnpm + Turborepo monorepo:

| Path | What |
|---|---|
| `apps/api` | Hono + tRPC API. Almost every procedure is in `apps/api/src/trpc/router.ts` (very large — search, don't read it whole). REST routes (uploads, CV files, job feeds) in `apps/api/src/routes/`. |
| `apps/workers` | Background "outbox drains": AI scoring, bulk CV parsing, email dispatch, transcripts, agent runs, Workday simulation. `apps/workers/src/lib/*-drain.ts`. |
| `apps/internal-portal` | Next.js 15 — the recruiter / HR / admin app **and** the public candidate pages. |
| `apps/partner-portal` | Next.js — recruitment partners / agencies. |
| `packages/db` | Drizzle schema + hand-written SQL migrations. |
| `packages/api-types` | zod schemas shared by API and portals, incl. the capability (permission) catalogue `capabilities.ts`. |
| `packages/ai-client` | Claude client, CV parser, ASR. |
| `packages/ai-scoring` | Screening-evidence criteria building + knockouts. |

**Live client: Solenis GBS India (pilot).** Their team started **full end-to-end testing on 11 Dec**. They log defects in the QA portal (`https://qa.hireops-ai.com`, a separate app in `~/Desktop/Workspace/hireops-qa` on the owner's machine, Railway project `hireops-qa`). Expect new defects daily; that is the main job this week.

Never name clients in anything public (marketing site, blog, social).

## 2. Environments

| What | Where | Notes |
|---|---|---|
| Solenis portal | `https://solenis.hireops-ai.com` | Vercel project `solenis-portal` — **auto-deploys from `main`**. |
| Solenis partner portal | Vercel `solenis-partner-portal` | auto-deploys from `main`. |
| Solenis API + workers | Railway project **`welcoming-sparkle`** (id `3d34fa66-2bbb-491b-9ebe-2106e1055bf0`), services `api`, `workers` | **Manual deploy** (see §3). API host `api-production-c213.up.railway.app`. |
| Staging (MindsSparc demo tenant, Deloitte demo) | Railway **`hireops-staging`** (id `ddd99c98-52c3-43f5-8c47-8a609856116d`) + Vercel `hireops-portal` / `hireops-partner-portal` at `app.hireops-ai.com` | Deploy API + workers here too on every release, so both stacks stay on the same code. |
| Marketing site | `hireops-ai.com` — separate repo `pocProjectWorkspace/hireops-marketing` | Not part of this work. |
| Vercel team | `cpsutharsan-gmailcoms-projects` | Pass `--scope cpsutharsan-gmailcoms-projects` to the CLI. |

**Solenis tenant:** id `98481ea5-59e8-43fa-a6d0-75154ff82457`, slug `solenis`. Test logins are generic (`admin1`, `recruiter1/2`, `hiringmanager1/2`, `panellist1/2`, … `@solenis-poc.hireops-ai.com`); the owner/Shankar has the password — **never put it in a file, a commit or chat**.

### Where the secrets live (names only)
- **Railway `api`**: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_KEK_SECRET`, `SIGNED_LINK_SECRET`, `CORS_ALLOWED_ORIGINS`, `DB_POOL_MAX` (=40), `NEXT_PUBLIC_SITE_URL`.
- **Railway `workers`**: the same DB/Supabase/signing ones + `RESEND_API_KEY`, `EMAIL_PROVIDER`, `EMAIL_FROM`, **`EMAIL_REDIRECT_TO`** (all platform email is redirected to one test inbox during the pilot — do not remove), `ASSEMBLYAI_API_KEY`, drain concurrency settings.
- **Vercel portals**: `NEXT_PUBLIC_API_BASE` and `NEXT_PUBLIC_API_BASE_URL` (the latter ends in `/trpc`), Supabase public keys, and for the partner portal its own `DATABASE_URL`.
- **Anthropic API key**: *not* an env var. It is **per tenant, encrypted in the database** (`integration_credentials`, type `ai_anthropic`, decrypted with `SUPABASE_KEK_SECRET`). If AI features suddenly fail with `credit balance is too low`, the Anthropic account behind that key needs topping up (happened 8 Dec) — then requeue failed scoring jobs (template: `docs/new-set/solenis-requeue-credit-failures.sql`).

## 3. How a change ships (follow exactly)

1. **Branch from `origin/main`**, never a stale local main: `git fetch origin && git switch -c fix/<name> origin/main`.
2. Make the change. Format: `npx prettier --write <files>`.
3. **Node 22 is required** for every pnpm/npx command (the default shell may be Node 20, which fails): `export PATH="$HOME/.nvm/versions/node/v22.14.0/bin:$PATH"` (adjust to Shankar's machine).
4. Typecheck only what you touched — the full `pnpm typecheck` takes ~11 minutes:
   `npx tsc --noEmit -p apps/api/tsconfig.json` · `-p apps/internal-portal/tsconfig.json` · `-p apps/workers/tsconfig.json`.
5. Tests: run **pure** test files only (`cd apps/api && DATABASE_URL=postgres://x:y@127.0.0.1:1/x npx vitest run test/<file>`; `cd packages/api-types && npx vitest run`). **Do not run the API suite against a real database** — many API tests write to the shared staging DB (they have wiped offers before). If a test file imports `poolDb`/seeds/`createCaller`, assume it needs a DB and skip it.
6. Commit, push, open a PR, merge to `main`. (On the owner's setup a hook blocks the agent from running `git push`; the human ran push/merge. Decide with Shankar whether his Claude may push.)
7. **Vercel portals deploy themselves from `main`** (~2–3 min). Check with `vercel ls solenis-portal --scope cpsutharsan-gmailcoms-projects`.
8. **Railway does NOT deploy from GitHub.** Deploy API + workers to **both** projects from a **clean checkout of `main`** (a fresh shallow clone outside iCloud is the most reliable):
   ```bash
   git clone -q --depth 1 --branch main https://github.com/pocProjectWorkspace/Hireops-Mindssparc.git /tmp/hireops-deploy
   cd /tmp/hireops-deploy
   for p in 3d34fa66-2bbb-491b-9ebe-2106e1055bf0 ddd99c98-52c3-43f5-8c47-8a609856116d; do
     for s in api workers; do railway up --service $s --detach -p $p -e production; done
   done
   ```
   Then poll `railway deployment list -p <id> -e production -s <svc> --json` until all four are `SUCCESS` (~3–5 min). Never `railway up` from a working copy with local changes — it uploads the directory, not the commit.
9. **Migrations are manual** and are not part of deploy. If you add one under `packages/db`, apply it to each database before deploying the code that needs it (uses the direct `:5432` URL, not the pooler `:6543`).
10. **Verify live** and record it in the tracker (§5).

### Data fixes on Solenis
Data corrections are SQL scripts in `docs/new-set/solenis-*.sql`, all with the same shape: `BEGIN; … SELECT 'check' …; \if :apply COMMIT \else ROLLBACK`. Always **dry-run first** (`psql "$DB" -X -v apply=0 -f script.sql`), read the check output, then run with `-v apply=1`. Get the DB URL from Railway (`railway variable list -p <id> -e production -s api --json`, `DATABASE_URL`, swap `:6543` → `:5432`). For read-only investigation set `PGOPTIONS='-c default_transaction_read_only=on'`. Don't paste the URL anywhere.

## 4. Rules that matter (learned the hard way)

- **Report honestly.** Say per item whether it was *verified live* (browser or DB check), *typechecked only*, or *not tested*. The owner was burned once by "all defects fixed" when several weren't — don't repeat it.
- **AI interview + notetaker produce evidence, not scores.** No hire/no-hire, no ratings, no sentiment/personality, no protected attributes. Screening quotes must be verbatim from the CV.
- **Platform, not Solenis-specific.** Anything configurable is platform default + tenant override; never hard-code Solenis behaviour.
- **RLS gotcha:** `public.users` and `tenant_user_memberships` are self-only under RLS, so colleague names come back null through the tenant DB ("member, member"). Use the service pool helper `displayNamesForMemberships` (`apps/api/src/lib/membership-names.ts`).
- **Tailwind:** `status-success-*` classes don't exist — use `status-positive-*`.
- **React:** don't read `e.currentTarget` / `e.target.files` inside a `setState` updater — copy the value first (this was the "Choose files does nothing" bug).
- **Workers:** a job claimed by a worker that gets redeployed mid-run must be reclaimable. The scoring, agent-run and Workday drains now reclaim stale claims (>15 min); email and transcripts already did. Keep that pattern in any new drain.
- **Notification dedup keys must include the recipient**, or only one recipient is ever emailed.
- **iCloud:** the owner's repo is under an iCloud-synced Desktop — git can be very slow and files can be 0-byte placeholders; ignore `* 2.ts` duplicates. Prefer a checkout outside iCloud.
- **Postgres connections:** `idle_in_transaction_session_timeout = 5min` is set on the DB role; if Reports pages say "Couldn't load", look for stuck idle-in-transaction connections first.

## 5. Current state (end of 11 Dec)

The live log is **`docs/new-set/SOLENIS-FIX-TRACKER-7DEC.md`** — keep it updated as you go (one row per change: items, PR, live where, how verified).

**Shipped 8–11 Dec (PRs #34–#46, all deployed to both projects):**
- Batch 1 (pre-demo): offer-acceptance metric, scorecard/decision guards, panel names, interview board, AI cost labels, many label fixes.
- Screening quality (#37): must-haves counted once, JD's real must-have sentences, years of experience from CV dates; all 462 Solenis applications re-screened.
- Offers (#38): **Offer approvals** page for the HR head, one draft per candidate, Extend explains approval, approval column follows the verdict. Workday re-import of an existing role creates a new draft.
- Interviews & access (#39, #40): hiring managers can score rounds they lead; no peeking at co-panellists before submitting; HM sees only own requisitions; candidate list follows requisition scope; knockouts & diverse-slate editor on live requisitions; "Needs rescheduling" flag; Reschedule opens on the current booking.
- Admin/polish (#41): Home for custom roles, module-off hides Upload CVs, rejected candidates' interviews cancelled, config changes in the audit log (IST).
- #42–#45: interview prep sees CV skills; location from CV; distinct candidate/requisition codes (`C-xxxxxx` / `REQ-xxxxxx` — **changed on 10 Dec**); Word CVs render in the viewer; CV upload "Choose files" fix; next step after upload; stuck screening jobs recover; downloads named after the candidate.
- #46: bulk Advance/Move confirm + per-row result; triage requisition filter + hot-zone shows job and time past SLA; reports (no negative days open, merged round names); watchlist drops long-past joiners; worker stale-claim recovery.

**Data scripts applied on Solenis** (all in `docs/new-set/`): `solenis-fixes-7dec*.sql`, `solenis-batch1-data.sql`, `solenis-upcoming-interviews.sql` (7 interviews 9–14 Dec), `solenis-jd-musthaves.sql`, `solenis-years-backfill.sql`, `solenis-rescore-outage.sql`, `solenis-requeue-credit-failures.sql`, `solenis-duplicate-drafts.sql`, `solenis-location-backfill.sql` (464/564 apps), `solenis-open-imported-reqs.sql` (42 Workday-imported reqs → posted; **they have no comp band yet**), `solenis-admin-config.sql` (sources + applicability).

## 6. Open items

| Item | Status | Notes |
|---|---|---|
| **N-32** multi-level approval chains (Req: HR → HM → Skip level → GSS leader; Offer adds Global Function Lead) | **ON HOLD — owner's decision.** Don't start. | Today each approval policy has one approver. Real feature (~2–3 days); scope with Solenis first. |
| **N-40** job feed on the raw Railway domain | **Deferred — owner's decision.** | Needs a custom domain (e.g. `api.hireops-ai.com`) on the Solenis API + updating every portal's API base. Do it only when nobody is mid-test. |
| Audit actor | Known gap | ~2,280 of ~2,400 row-change audit rows since 20 Nov have no actor ("system"). Config changes now carry the actor. Fix = set `app.actor_*` on every tenant transaction. |
| 42 opened Workday requisitions | Data | No comp band → comp desk shows "No verdict". Solenis to provide bands. |
| Nazia Siddiqui on Product Coordinator I | Data | Added by the owner's test upload on 10 Dec (it was her CV). Remove from that role if Solenis asks. |
| 100 applications without a location | Data | Their CVs don't state one; the "location before Panel interview" gate will ask a recruiter to fill it. Expected behaviour. |
| Not browser-verified | Retest | Most of #39–#46 was typechecked and deployed but not clicked through as each persona (HM scoping, scorecards, knockout editor, rescheduling, bulk confirm, hot zone). If a tester reports one of these, check it as that persona first. |

## 7. Working with the testers' defects

- Defects arrive in the QA portal (statuses include *pending with MindsSparc* / *pending Solenis retest*). When fixed and live, mark them *pending Solenis retest* with a one-line explanation in plain language.
- For each defect: reproduce or read the data first (read-only SQL), find the root cause, fix at the platform level, typecheck, ship, verify live, update the tracker, then the QA portal.
- Keep explanations to Solenis non-technical. Never claim something is fixed that you haven't verified.

## 8. People

- **Owner:** away for 7–8 days from 11 Dec. Shankar is in charge in the meantime.
- **Solenis testers:** working from the QA portal and the Solenis test logins.
- **Sinchana / Shankar** have run demos before from `docs/new-set/SOLENIS-ADMIN-DEMO-GUIDE.html` (kept local — it contains logins and is not committed).


---

## 9. Update — 13 Dec (UI & performance round, PRs #48–#52)

**Infrastructure changed (important):**
- The Solenis Railway services (`welcoming-sparkle` → `api`, `workers`) now run in **Southeast Asia (Singapore)**, next to the Supabase database (ap-southeast-1). They were in us-west2, which put ~176 ms on every database query. Don't move them back. Changed with `railway service scale --service <svc> southeast-asia=1 us-west2=0`.
- The Vercel projects `solenis-portal` and `solenis-partner-portal` render in **sin1** (Singapore). Staging (`hireops-staging`, `hireops-portal`) was **not** moved.
- Result: DB round trip 176 ms → 3 ms; pages 4–9 s → 0.3–0.6 s.

**Product changes:**
- **Requisition ID** everywhere = the Workday ID token (`JR-…`, `R00…`; some exports carry "R0024651 Title (Open)" — only the first token is used), else `REQ-XXXXXX` (md5 of the id). Helper: `apps/api/src/lib/requisition-ref.ts` (SQL + TS) and `apps/internal-portal/src/lib/requisition-ref.ts` (browser md5). Candidates search matches it.
- **Triage** (PR #54) is the recruiter's work queue: `components/triage/TriageQueue.tsx` with tabs Awaiting decision (`awaitingDecision` filter: interview stage, a completed round, nothing scheduled) / Past SLA (`pastSlaOnly`) / New applications, each row reusing Candidates' `RowActions`. Candidates stays the full list (it also has "Past SLA only"). The old HotZone/MomentumFeed components are unused.
- **Advance** into the interview stage now schedules instead (row button reads "Schedule"; candidate panel opens the schedule form). The API refuses a forward move into `tech_interview` with no booked round — expect bulk moves to list such rows as skipped.
- **Workday re-import** matches on the ID token (`workdayIdToken` in router.ts), so the duplicate problem can't recur.
- **Pilot email redirect** tags by recipient: `hireops.poc+candidates@`, `+staff@`, `+partners@` (`packages/notifications/src/redirect.ts`).
- **Scheduling defaults (Solenis)**: unset availability = busy; hours 09:00–18:00.
- **Terminology**: Requisition (the opening, with its ID) / Role (job title) / Job description. Menu: "Requisition approvals", "Job descriptions".
- **Collapsible menu** (`components/nav/NavGroup.tsx`): Recruiting, Requisitions, Interview panel open by default.

**Data scripts added:** `solenis-dup-workday-reqs.sql` (applied), `solenis-scheduling-defaults.sql` (applied).

**Open:** "schedule form closed on its own" — not reproduced; ask the tester for the screen and last click.


## 10. Update — 13 Dec evening (PR #56 + follow-ups)

- **Email (important):** the Resend account is in **sandbox** — it only delivers to `hireops.poc@gmail.com`. The pilot redirect must send to that exact address (no `+tags`, they get 403). Candidate / Staff / Partner copies are distinguished by a subject prefix `[Candidate · To: …]` (`packages/notifications/src/redirect.ts`, `pilotCopyLabel`). Real recipients need the domain verified in Resend.
- **Schedule form:** date picker + 15-minute time list labelled AM/PM (`InterviewScheduleSection.tsx`, `TIME_OPTIONS`), out-of-hours warning. "Find common slots": picking one slot fills the form; changing round/duration/panel re-runs the search (`SlotFinder.tsx`).
- **Booking moves the stage** only when booked through the app (`syncStageForRound`). Interviews inserted by SQL scripts must also update `applications.current_stage` (my 8 Dec script didn't — fixed by `solenis-stage-and-email-fix.sql`).
- **Missing info** is paged (50/page; `listMissingInfo` takes offset/limit and returns `total`).
- **Data for testers:** use JR-260452 Accounts Payable Analyst; see the tracker for which panellists have availability.
- **Open:** Preeti Iyer's Round 1 is booked for 21 Dec 22:00 (a pre-fix AM/PM slip) — the team should reschedule it.


## 11. Update — 14 Dec (PRs #57, #58)

- **Missing info** is paged 50 per page (PR #57). It had rendered every row — a 9 MB page that froze the browser.
- **Requisition clean-up (data):** 39 requisitions with no interview rounds, no salary band and no candidates were **cancelled** (`solenis-cancel-empty-reqs.sql`, user decision "B + A(a)"). The five "(Aug 2026)" copies were **kept** on purpose (they hold demo candidates, offers and onboarding). Solenis now has 16 posted requisitions. Cancelled ones can be re-opened.
- **Pick-a-time emails (PR #58):** the email dispatcher (`apps/workers/src/lib/dispatcher.ts`) skips a `candidate.interview_slot_offer` email whose offer is no longer `open` (it reads the offer id from the dedup key `interview_slot_offer:<offerId>:<candidateId>`). A replaced or withdrawn link shows "These times have been replaced. Please use the most recent email" (`SlotPicker.tsx`, reason `offer_superseded`).
  - Lesson: when re-queuing failed emails, check whether what they refer to is still current — re-sending a superseded slot offer confused a tester.
- **Find common slots** is a live tRPC query (`SlotFinder.tsx`): after the first search, changing round, duration or panel re-runs it.
- **Interview email times** use the tenant's scheduling time zone in 12-hour form via `formatInZone` (`apps/api/src/lib/interview-scheduling.ts`): "Mon, 21 Dec 2026, 10:00 AM IST". The recruiter "Book" path used to print UTC.
- **Round names in emails:** `renderTemplate` (`packages/email-templates/src/render.ts`) drops a trailing "round" from `roundName` (templates already say "the X round").
- **Not yet verified live:** the email time format, the stale-email skip and the live slot search all need one real booking to confirm (suggested Monday test with Novi).
- **Test data guidance:** JR-260452 Accounts Payable Analyst for end-to-end runs; panellists with availability are listed in the tracker.
