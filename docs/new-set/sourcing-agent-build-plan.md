# Outbound sourcing agent — assessed build plan

Date: 2026-12-18 · Source: Deloitte and Solenis have both asked for "an outbound agent that scouts
the internet for profiles matching a requisition". Assessed against the local checkout at
`fix/admin-learning-guid` (`e1cad0e`, latest local migration **0121**).

**Basis warning.** `DELOITTE-SPRINT-PLAN.md` was written against `origin/main` @ `0177e82` with
migrations ≤ 0137, so this checkout is behind. Re-verify §2 and take the next migration number from
`origin/main` before dispatching anything.

> **Revalidated 18 Dec 2026 against `origin/main` @ `7c5fc5c` — read §0 first.** It changes the
> build order and supersedes §5's sequencing and the "Basis warning" above.

## 0. Revalidation and revised order (18 Dec 2026)

**What changed in the brief (owner, 18 Dec).** Both clients need sourcing available to use. For
Deloitte it must work per subcontractor, on the subcontractor's own Naukri / LinkedIn Recruiter
seat, not Deloitte's and not a tenant-wide one. For Solenis the seat can be Solenis's own or its
partner's (Hudson).

**Decisions taken.**

- **No job-board login is stored or automated** (rule 1 stands). "Their credentials" means the
  recruiter runs the search under their own seat; HireOps writes the search and takes the results
  back in. Vendor-issued keys per organisation (Resdex API, LinkedIn RSC) stay in SRC-5.
- **The licence holder is whoever runs the search.** A tenant recruiter = the tenant; a partner
  portal user = their `partner_org`. Ownership follows the holder: a candidate a partner submits is
  that partner's claim (existing `candidate_ownership_claims`); one the tenant uploads carries none.
- **Deloitte subcontractors are modelled as `partner_orgs` for now** (owner, 18 Dec). The Deloitte
  org model (S1–S2, `owner_org_id`) is not on main; move sourcing onto it when it lands.
- **Assisted search and import comes first** (was SRC-4). It needs no vendor, no counsel sign-off
  on a data source, and is per-subcontractor by nature. The licensed data API (old SRC-1.4) and
  outreach (old SRC-3) follow.

**§2 re-verified on main.**

| Item | Finding |
|---|---|
| Next migration | **0140** (main is at 0139) |
| `application_source` enum | `career_site, referral, partner_empanelled, partner_adhoc, job_board, agency_search, talent_pool, whatsapp, bulk_upload`. No sourced value. `applications.source_detail` (0138, `^[a-z0-9_]{1,40}$`) can carry `naukri_resdex` / `linkedin_recruiter` without DDL |
| `integration_credentials` | Tenant-scoped, unique per (tenant, type). Not usable per org as is. Not needed until SRC-5 |
| Module entitlement | Exists: `PLATFORM_MODULE_KEYS` + `requireModule`; keys are data, so adding `sourcing` needs no DDL |
| Org model / `cv_documents` / talent bank | Absent. `partner_orgs` and the partner portal (reqs, submit, submissions) exist |
| Bulk CV intake | Exists (`bulk_cv_upload` module, `bulk-cv-drain`): the import half of assisted sourcing for tenant recruiters |
| AI features | 18 keys; add `sourcing_spec` |
| AI budget | Still alert-only (`ai-budget-scan`); no hard stop. Matters from the data-API phase, not before |
| Workers | Eight drain loops now |
| Not yet checked | Whether the approval queue can gate a batch; whether inbound email is live. Both only matter for outreach |

**Revised sequence.**

| ID | Ticket | State |
|---|---|---|
| SRC-A1 | **Sourcing brief per requisition.** Migration 0140 `requisition_sourcing_briefs`; AI drafts a search spec from the JD, must-haves and location (feature key `sourcing_spec`, module `sourcing`); a recruiter edits it; Naukri Resdex and LinkedIn Recruiter search strings are derived from the spec by pure functions; "Source candidates" card on the requisition page | First |
| SRC-A2 | Brief shown read-only in the partner portal on an assigned requisition (Hudson, Deloitte subcontractors), next to the existing Submit flow | After A1 |
| SRC-A3 | Attribution: `source_detail` set on tenant bulk uploads and partner submissions that came from a brief ("found on"), and a per-requisition count by holder and board | After A2 |
| SRC-A4 | Bulk submit in the partner portal (a Resdex export is many CVs; today partners submit one at a time). Size after A2 is in use | Candidate |
| SRC-B | Licensed data API: old SRC-0.2 bake-off, then SRC-1.x. Unchanged, still gated on D-S1 | Later |
| SRC-C | Outreach and conversion: old SRC-3 | Later |

A prospect store is not needed for SRC-A: a CV a recruiter exports from their own seat and uploads
enters through the same intake as any other CV, with the same notices. It returns with SRC-B.

Read alongside:
- `docs/new-set/PLAN-C-cv-intake-repository-bgv.md` — the CV repository and "talent search from a
  req" (C1, C6). Source layer 0 of this plan is that work.
- `docs/new-set/deloitte/DELOITTE-SPRINT-PLAN.md` — L1, L5, L7, L10, L12 and D4 constrain this plan.
- `docs/new-set/ai-interview-build-plan.md` — the "evidence, no score" rule this plan reuses.

---

## 1. The ask, restated

"Scout the internet" means, in practice, LinkedIn and Naukri. Neither can be crawled:

- **LinkedIn.** Proxycurl, the main LinkedIn-scraping API, was sued by LinkedIn in January 2025 and
  shut down in July 2025. LinkedIn's official APIs are gated behind its partner programmes and do
  not expose member search.
- **Naukri.** No public developer API. Resdex access from an ATS is a paid commercial integration
  arranged with Naukri.

So the product is **not a crawler**. It is a sourcing orchestrator: it turns a requisition into
searches across sources the tenant is licensed to use, ranks what comes back with evidence, and
lets a recruiter approve who gets contacted. Deloitte's security review (S9) will ask where every
profile came from; this design can answer that per field.

Three rules hold for every phase:

1. **Licensed or first-party sources only.** No scraping of logged-in pages, no third-party scraper
   actors, no shared recruiter-seat credentials stored in HireOps.
2. **A person approves outreach.** The agent proposes; a recruiter sends. No autonomous contact.
3. **Evidence, no score.** A prospect is shown with must-have coverage and the source text behind
   each claim, the same rule as `interview_notes` and the AI-interview evidence report.

## 2. What already exists

Verified in this checkout:

- **Must-haves per requisition.** `jd_skills` has `skill_name`, `weight`, `is_required`,
  `min_years_experience` per JD version. This is the search spec's raw material.
- **Scoring and knockouts.** `packages/ai-scoring` exports `evaluateKnockouts` (deterministic) and
  `buildAIScoringPrompt`. Knockouts run on a parsed CV shape, so they can run on a normalised
  prospect profile unchanged.
- **Resume parser.** `packages/ai-client/src/parsers/resume.ts` and `resume-schema.ts`. The schema
  is the normalisation target for every connector.
- **PII masking.** `packages/ai-client/src/pii-mask.ts`.
- **Identity for dedup.** `persons` has `email_normalised`, `phone_normalised` and `linkedin_url`.
  `candidate_dedup_attempts` and the `dedup_decision` enum exist.
- **Ownership.** `candidate_ownership_claims` is keyed to `partner_org_id` with a 6-month expiry
  and a one-active-claim-per-person partial unique index; `ownership-claim-sweep` runs in workers.
- **Drain pattern.** `apps/workers/src/index.ts` runs six drain loops (notification, workday,
  ai-score, agent-run, transcript, ai-interview-evidence). `ai-score-drain.ts` is the template.
- **AI feature registry.** `AI_FEATURE_KEYS` in `packages/api-types/src/ai-settings.ts` (14 keys).
  A new key brings the kill switch, model allowlist, tenant BYO key and `ai_usage_logs`.
- **Per-tenant source config.** `tenant_application_sources` has `source_enum`, `enabled`,
  `ingestion_mode` and a `config` jsonb.
- **Credential store.** `integration_credentials` plus `packages/db/src/kms`.
- **Agent tables.** `agent_runs`, `agent_run_outbox`, `agent_actions`, `agent_approval_requests`,
  `agent_approval_rules`, `automation_agents`; executors `draft-message` and `send-message` in
  `packages/agent-actions`.
- **Messaging.** `packages/notifications` (Resend adapter, signed links),
  `candidate_inbound_messages`, `tenant_email_template_overrides`.
- **Audit.** `pii_access_log`, `audit_logs`.

Not verified — these files were locked by iCloud sync when this plan was written. Confirm at SRC-0:

- The `application_source` enum values (whether a sourced/outbound value exists).
- The `integration_credentials` type CHECK. Plan C notes it lacked `sharepoint` and that no app
  code read the table at the time.
- Whether the agent approval queue can gate a bulk outreach batch, or only single drafts.
- Whether `candidate_inbound_messages` is fed by a live inbound-email route.
- Whether the AI budget hard-stops. Plan C says it only alerted; Deloitte L10 requires hard caps.
- `tenant_modules` (C1-F10) and the org-RLS work from Deloitte S1–S2 — neither is in this checkout.

Confirmed absent here: `cv_documents` and any talent-pool table. **Plan C's repository is not
built in this checkout**, so layer 0 below has a dependency.

## 3. What is new

1. A **prospect** store, separate from `persons`. A prospect has not applied and has not consented
   to anything; it must not enter the candidate tables until the person responds.
2. A **connector seam** for external people-data sources, with the first non-token-priced,
   per-record cost since ASR.
3. A **query planner**: requisition → per-source structured queries.
4. A **sourcing run** worker with credit budgets and hard caps.
5. A **shortlist review** screen at volume (Solenis runs 50–60 reqs in parallel; aggregate first,
   per-req drill-down second).
6. **Outreach sequences** with opt-out, a suppression list and reply-to-applicant conversion.
7. A **retention sweep** for prospects never contacted or never responding.

## 4. Design

### 4.1 Source layers

| Layer | Source | Legal footing | Cost | Phase |
|---|---|---|---|---|
| 0 | **Rediscovery**: past applicants and the CV repository (Solenis); the talent bank (Deloitte, L7) | First-party; purpose basis per CV (Plan C §3.1) | None | P1 if C1 exists, else P2 |
| 1 | **Licensed people-data API**: People Data Labs, Coresignal or Crustdata | Vendor licence + DPA; vendor is the source of record | Per record / per credit | P1 |
| 2 | **Tenant's own licences**: Naukri Resdex, LinkedIn Recruiter | The tenant's own contract; a recruiter runs the search under their own seat | Already paid by tenant | P3 (assisted), P4 (API if partnership lands) |
| 3 | **Open professional web**: GitHub, publications, patents, conference speakers, via a search API | Public, non-logged-in pages; per-site terms checked | Per query | P3 |

Layer 2 in P3 is **assisted, not automated**: the agent writes the boolean string and filters for
Resdex or LinkedIn Recruiter, the recruiter runs it under their own login, exports or downloads the
CVs through the vendor's own feature, and uploads them into the run. HireOps never holds a job-board
login.

### 4.2 Pipeline

```
 requisition (JD version, jd_skills, knockouts, location, comp band)
        │
        ▼
 1. SEARCH SPEC      LLM → structured spec: titles + synonyms, must-have skills, nice-to-haves,
        │            years, locations, target/excluded companies. Recruiter can edit. Versioned.
        ▼
 2. QUERY PLAN       per enabled connector: translate spec → native query; assign credit budget
        │
        ▼
 3. RETRIEVE         connector.search() → raw profiles (search tier only; no contact data yet)
        │
        ▼
 4. NORMALISE        → resume-schema shape + provenance per field (source, fetched_at)
        │
        ▼
 5. DEDUP + GATES    match persons (linkedin_url, email, E.164 phone) → existing candidate?
        │            suppression list? active ownership claim? already in this run?
        ▼
 6. EVIDENCE         evaluateKnockouts → drop hard fails; LLM maps profile to each must-have
        │            with the supporting source text; tier = strong / possible / weak. No score.
        ▼
 7. SHORTLIST        recruiter reviews, approves or dismisses (dismiss reason captured)
        │
        ▼
 8. ENRICH           contact data fetched ONLY for approved prospects (this is the costly call)
        │
        ▼
 9. OUTREACH         drafted sequence → recruiter approves the batch → send → opt-out honoured
        │
        ▼
10. CONVERT          reply or apply-link click → consent captured → person + application created,
                     source = sourced, ownership rule applied → normal funnel
```

Steps 1–6 run in the worker from a `sourcing_run_outbox`. Steps 7 and 9 always wait for a person.

### 4.3 Connector seam

New package `packages/sourcing-connectors`, same shape as `ai-client` / `asr` (interface, vendor
adapters, local fixture mode for tests and demos):

```ts
export interface SourcingConnector {
  key: string;                                   // 'pdl' | 'coresignal' | 'repository' | 'upload' | …
  capabilities: { search: boolean; enrichContact: boolean; freshnessDays: number | null };
  estimateCost(query: SourceQuery): CostEstimate;            // credits, before the call
  search(query: SourceQuery, opts: { limit: number; cursor?: string }): Promise<SearchPage>;
  enrichContact?(ref: ProspectRef): Promise<ContactResult>;  // approved prospects only
}
```

`repository` (layer 0) and `upload` (layer 2 assisted import) implement the same interface, so the
pipeline has one path.

### 4.4 Data model (all tenant-scoped, RLS; org-scoped where Deloitte's org RLS applies)

| Table | Purpose | Key columns |
|---|---|---|
| `sourcing_runs` | One run per requisition per trigger | `requisition_id`, `spec_version`, `status`, `connectors[]`, `credit_budget`, `credits_used`, `started_by`, `owner_org_id` |
| `sourcing_search_specs` | Versioned, editable spec | `requisition_id`, `version`, `spec` jsonb, `model`, `prompt_version`, `edited_by` |
| `sourcing_run_outbox` | Drain queue | cloned from `ai_score_outbox` (lease, `attempt_cap`) |
| `prospects` | A found person who has not applied | `identity_keys` (hashed linkedin/email/phone), `profile` jsonb (resume-schema shape), `provenance` jsonb, `retention_until`, `matched_person_id` |
| `prospect_matches` | Prospect × requisition | `run_id`, `tier`, `evidence` jsonb (per must-have: met / partial / no evidence + source text), `status` (new / approved / dismissed / contacted / responded / converted), `dismiss_reason` |
| `prospect_contacts` | Contact data, fetched after approval | `prospect_id`, `channel`, `value` (encrypted), `source`, `fetched_at` |
| `outreach_sequences` / `outreach_messages` | Steps and sends | `match_id`, `step`, `channel`, `approved_by`, `sent_at`, `outcome` |
| `sourcing_suppressions` | Do-not-contact | `identity_hash`, `reason` (opt-out / erasure / client list), `scope` (tenant) |
| `sourcing_usage_logs` | Credit ledger | `connector`, `operation` (search / enrich), `units`, `cost_minor`, `run_id`, `org_id` |

Contact data is kept out of `prospects` on purpose: the search-tier record is what most prospects
will ever be, and it can be purged without touching anyone who was actually contacted.

### 4.5 Ownership — the rule to settle before Deloitte's pilot

A sourced prospect who converts must land in an ownership state the existing rules understand.

- **Solenis (partner model).** At step 5, a prospect matching a person with an **active partner
  claim** is flagged, not hidden: contacting them directly inside a claim window is a fee dispute.
  Recommended: blocked from outreach by default, tenant setting to override. A converted sourced
  candidate carries no partner claim.
- **Deloitte (org model, L1/L7).** A run is started by a subcontractor recruiter, so the run and
  its matches carry that `owner_org_id`. On conversion the candidate is owned by that org under the
  tenant's duplicate rule (L5): `first_submit_wins` treats conversion as the submit event. Two
  subcontractors can independently find the same person from a data API; the first conversion wins
  and the second org sees "already in pipeline", without seeing whose.
- **Talent bank as layer 0 for Deloitte.** Whether subcontractors may search Deloitte-owned
  talent-bank candidates, and whether a placement from it still earns the per-placement payable
  (L8), is a commercial decision. **🔴 HUMAN, Deloitte call** (D-S4 below).

### 4.6 Data protection

Not legal advice. Both clients' counsel must approve the source list before P1 ships to them.

- **Roles.** Tenant is the data fiduciary / controller; HireOps the processor; the data vendor an
  independent source. The vendor DPA and its permitted-use clause (recruiting must be a permitted
  use) are checked in SRC-0.
- **India (DPDP).** Section 3(c)(ii) puts data a person has themselves made public outside the
  Act, but published legal commentary warns the exclusion depends on verifying how the data became
  public and does not cover indiscriminate collection. Design to the stricter reading: provenance
  per field, minimal fields, short retention, opt-out on first contact.
- **EU / Turkey (if Solenis extends beyond India).** GDPR Art. 14 notice on first contact, and
  recruitment AI is a high-risk category under the EU AI Act. Keep those geographies switched off
  per tenant until reviewed.
- **Controls built in from P1:** provenance on every field; no inference or filtering on protected
  characteristics (spec validator rejects such terms, reusing the JD bias lexicon); PII masking
  before any LLM call; every prospect view through `pii_access_log`; retention default of 90 days
  for never-contacted prospects and 12 months after last contact (tenant setting); suppression
  checked at steps 5, 8 and 9; erasure removes prospect, contacts and matches and writes a
  suppression hash.
- **Outreach.** Sent from the tenant's domain (Deloitte D4 applies), names the hiring
  organisation, says where the profile was found, and carries a one-click opt-out.

## 5. Build sequence

House rules apply: one gated ticket at a time, prompt and query logic in `apps/api/src/lib/*`, new
surfaces use `PageContainer`, never `git add` a directory. Everything ships behind a `sourcing`
module entitlement (L12) so merging cannot change behaviour for a tenant without it. Durations are
estimates for one executor stream and assume no Solenis pilot fixes preempt.

### Phase SRC-0 — decisions and vendor bake-off (~3–4 days, mostly human)
| ID | Ticket |
|---|---|
| SRC-0.1 | Re-verify §2 against `origin/main`; close the "not verified" list; fix the next migration number |
| SRC-0.2 | **Vendor bake-off.** Take 10 real reqs (5 Solenis India, 5 Deloitte-style). Run the same spec on People Data Labs, Coresignal and Crustdata trials. Measure: India coverage, profiles meeting must-haves in the top 50, staleness (current employer correct on a 30-profile spot check), contact hit rate, cost per approved prospect. **🔴 HUMAN picks the vendor** |
| SRC-0.3 | Vendor DPA and permitted-use review; client counsel sign-off on the source list |
| SRC-0.4 | Answers to §8 from both clients |

### Phase SRC-1 — search to shortlist (~2–2.5 wks) · *the demo*
| ID | Ticket |
|---|---|
| SRC-1.1 | Migration: `sourcing_runs`, `sourcing_search_specs`, `sourcing_run_outbox`, `prospects`, `prospect_matches`, `sourcing_usage_logs`, `sourcing_suppressions`; RLS + `db:lint:rls`; `sourcing` module entitlement |
| SRC-1.2 | `packages/sourcing-connectors`: interface, local fixture connector, cost estimator |
| SRC-1.3 | Search-spec generator (`apps/api/src/lib/sourcing-spec.ts`), new feature key `sourcing_spec`; protected-term validator; recruiter edit + versioning |
| SRC-1.4 | First vendor adapter (winner of SRC-0.2): search tier only; credentials via `integration_credentials`; tenant BYO key supported |
| SRC-1.5 | `sourcing-run-drain` worker (seventh drain loop): plan → retrieve → normalise → dedup/gates → knockouts; credit budget with **hard stop** |
| SRC-1.6 | Evidence mapper, feature key `sourcing_evidence`: per must-have verdict + source text, tiering, quote verification (reuse the AI-interview verify approach) |
| SRC-1.7 | UI: "Source candidates" on the requisition; run status; shortlist table with tier, evidence drawer, approve / dismiss; aggregate sourcing view across reqs |
| SRC-1.8 | Admin: enable connectors, keys, monthly credit cap per tenant (and per org for Deloitte) |

Exit: on a real req, a recruiter gets a tiered shortlist with evidence in minutes, and can see what
the run cost. No contact data fetched, nobody contacted.

### Phase SRC-2 — rediscovery (~1 wk, after Plan C C1 / Deloitte talent bank)
| ID | Ticket |
|---|---|
| SRC-2.1 | `repository` connector over `cv_documents` (Solenis) with the purpose-basis filter from Plan C §3.1. This **is** Plan C C6; build it once, here |
| SRC-2.2 | `talent_bank` connector (Deloitte), visibility per D-S4 |
| SRC-2.3 | Run order: layer 0 first, external layers only for the remaining shortfall against a target shortlist size |

If C1 is not scheduled, SRC-2.1 can ship a reduced version over past applications to earlier reqs.
Confirm where parsed CV data is stored before sizing that.

### Phase SRC-3 — outreach and conversion (~2 wks)
| ID | Ticket |
|---|---|
| SRC-3.1 | Migration: `prospect_contacts`, `outreach_sequences`, `outreach_messages`; contact enrichment on approval only |
| SRC-3.2 | Sequence drafting (reuse `draft-message`), tenant templates, batch approval in the agent approval queue |
| SRC-3.3 | Send via `packages/notifications`; opt-out signed link; suppression enforcement; send-rate limits per domain |
| SRC-3.4 | Reply handling: inbound route → `responded`; apply link (signed, single-use) → consent → person + application with source = sourced; ownership rule from §4.5 |
| SRC-3.5 | Retention sweep job; erasure tooling |
| SRC-3.6 | Funnel report: found → approved → contacted → responded → applied → hired, cost per stage, by connector |

WhatsApp outreach is out of scope for SRC-3: it needs a Business API provider and pre-approved
templates, and cold recruiting messages are a policy risk. Revisit after email results.

### Phase SRC-4 — assisted import and open web (~1.5 wks)
| ID | Ticket |
|---|---|
| SRC-4.1 | Boolean-string and filter generator for Resdex and LinkedIn Recruiter from the search spec |
| SRC-4.2 | `upload` connector: recruiter drops exported CVs into a run; parsed, deduped, evidenced like any other source |
| SRC-4.3 | Open-web connector for niche technical reqs (search API → public pages → normalise), off by default |

### Phase SRC-5 — Naukri integration (external dependency, not scheduled)
Open a partnership conversation with Naukri now; it has a commercial lead time and both clients are
India-first. Build only once API terms are in hand.

### Sequencing against the Deloitte programme
Deloitte S2 runs this week, S3 is the short week before the gala (29–31 Dec), and the pilot wave is
mid-February. Recommended: SRC-0 now (it is mostly decisions), SRC-1 from 4 Jan in its own worktree
as a parallel track (it shares no files with Track A beyond the migration sequence and
`ai-settings.ts`), SRC-3 after the pilot wave. Showing sourcing at the gala would mean a
fixture-connector demo only; say so if it is shown. **🔴 HUMAN decides.**

## 6. Cost model

Two cost lines, both new to pricing:

- **Data credits.** Search-tier records are cheap and enrichment is the expensive call, which is
  why enrichment sits after approval. Measure cost per approved prospect in SRC-0.2 before quoting
  either client. Do not quote from vendor list prices.
- **AI tokens.** One spec call per run plus one evidence call per retrieved profile that passes
  knockouts. Cap profiles evidenced per run (default 100) and use the cheaper model tier for
  evidence if SRC-0.2 quality holds.

Commercial options: (a) bundle credits into the tier allowance with overage (fits L10), or (b)
tenant brings its own vendor key and pays the vendor directly. Build both; default Deloitte to (a)
and offer Solenis (b) if procurement prefers.

## 7. Open decisions

| # | Decision | Needed by | Recommendation |
|---|---|---|---|
| D-S1 | Data vendor | End of SRC-0 | Decide on bake-off numbers, India coverage weighted highest. **🔴 HUMAN** |
| D-S2 | Bundled credits or BYO key | SRC-1.8 | Support both; see §6 |
| D-S3 | Outreach inside an active partner claim (Solenis) | SRC-1.5 | Block by default, tenant override |
| D-S4 | Talent-bank visibility to subcontractors and payable on placement (Deloitte) | SRC-2.2 | Raise with Deloitte now. **🔴 HUMAN, Deloitte call** |
| D-S5 | Sending domain for outreach | SRC-3.3 | Follow Deloitte D4; Solenis subdomain |
| D-S6 | Retention periods for prospects | SRC-1.1 | 90 days uncontacted, 12 months after last contact, tenant-configurable |
| D-S7 | Geographies enabled | SRC-1.8 | India only until counsel reviews others |
| D-S8 | Start SRC-1 before or after the Deloitte pilot wave | Now | Parallel track from 4 Jan. **🔴 HUMAN** |

## 8. Questions for Deloitte and Solenis

1. Which licences do you hold: Naukri Resdex (how many seats), LinkedIn Recruiter (seats, and is
   Recruiter System Connect enabled), others?
2. Which geographies and role families should the agent cover first?
3. Who sends outreach, from which domain, and under whose name (subcontractor or Deloitte)?
4. Does your candidate privacy notice cover contacting people found through third-party data, and
   what retention do you require?
5. Do you have a do-not-contact list (clients, competitors under no-poach terms, former employees)?
6. Expected volume: reqs per month that would use sourcing, and target shortlist size per req.
7. Deloitte only: may subcontractors search the talent bank, and how is a placement from it paid?
8. Solenis only: should a sourced candidate be visible to RPO / agency users?

## 9. Risks

- **Coverage in India is the product.** If no vendor returns enough relevant Indian profiles, layer
  1 is weak and the plan leans on layers 0 and 2. SRC-0.2 exists to find this out for the price of
  three trials.
- **Stale profiles.** Vendor data can be weeks old. Show `fetched_at` and the vendor's last-updated
  date on every profile; never present current employer as fact.
- **Vendor legal exposure.** Some vendors' own collection methods are contested. Prefer vendors
  that publish sourcing methodology and hold SOC 2 / ISO 27001; keep the connector seam so a vendor
  can be swapped in a sprint.
- **Deliverability and reputation.** Cold outreach from a new domain gets filtered. Warm the
  domain, cap daily sends, and keep recruiter approval on every batch.
- **Ownership disputes.** Unresolved D-S3 / D-S4 will surface as a fee argument with a partner or a
  subcontractor. Settle both before any outreach ships.
- **Scope pull on the Deloitte programme.** The pilot wave date already assumes slip for Solenis
  fixes. A second parallel track needs its own executor stream and must not share Fable's review
  bandwidth in sprint weeks S3 and S10.

## 10. Kickoff prompt

> You are Fable, orchestrating the HireOps outbound sourcing build. Read
> `docs/new-set/sourcing-agent-build-plan.md` in full, then Plan C §3 and the Deloitte sprint plan
> §1–§3. Start with SRC-0.1: re-verify §2 against `origin/main`, close the "not verified" list and
> report the next migration number. Do not dispatch SRC-1 until D-S1 is decided. Use the executor
> ticket template and gates from the Deloitte sprint plan §3.3–§3.4 and §5, one ticket per
> executor, each in its own worktree.

## References

- Proxycurl shutdown: https://pipeline.zoominfo.com/sales/proxycurl-alternatives
- LinkedIn official API limits: https://dev.to/agenthustler/linkedin-scraping-in-2026-api-benchmarks-legal-risks-and-what-actually-works-2ldc
- Naukri has no public API: https://jobspipe.dev/blog/naukri-api.md
- Naukri ATS integration is a paid module: https://support.greenhouse.io/hc/en-us/articles/16297968058651-Naukri-integration
- People-data API comparison: https://pin.com/blog/best-people-search-apis
- Vendor refresh cadence: https://www.herohunt.ai/blog/ai-profile-search-the-ultimate-api-guide-2026
- DPDP s.3(c)(ii): https://www.india-briefing.com/news/india-dpdp-act-publicly-available-personal-data-46899.html/
- Limits of the DPDP public-data exclusion: https://law.asia/publicly-available-data-dpdpa/
