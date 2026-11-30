import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  numeric,
  bigint,
  integer,
  boolean,
  jsonb,
  timestamp,
  index,
  unique,
  foreignKey,
  check,
  pgPolicy,
} from "drizzle-orm/pg-core";
import { tenants } from "./tenants";
import { candidates } from "./candidates";
import { requisitions } from "./requisitions";
import { tenantUserMemberships } from "./tenant-user-memberships";
import { partnerOrgs } from "./partner-orgs";
import { partnerUsers } from "./partner-users";
import { applicationSourceEnum } from "./application-source";
import { applicationStageEnum } from "./application-stage";

/**
 * Per-submission-to-a-requisition row. The central table of the
 * recruitment lifecycle.
 *
 * Source is stored explicitly even though it usually mirrors the
 * candidate's source on first insert, because a single candidate can
 * apply to multiple reqs via different channels (referral for one, job
 * board for another).
 *
 * source_partner_id / submitted_by_partner_user_id carry partner
 * attribution, FK-enforced since 0113 (composite (tenant_id, id) refs, the
 * house cross-tenant-unrepresentable style). The SQL uses the PG15+
 * column-targeted `ON DELETE SET NULL (<col>)` — a plain SET NULL on a
 * composite FK would try to null tenant_id too. Deleting a partner org/user
 * therefore lapses attribution without touching the application.
 *
 * RLS: standard tenant_isolation. Trigger: audit_record_change() fires.
 */
export const applications = pgTable(
  "applications",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    candidateId: uuid("candidate_id").notNull(),
    requisitionId: uuid("requisition_id").notNull(),
    source: applicationSourceEnum("source").notNull(),
    currentStage: applicationStageEnum("current_stage").notNull().default("application_received"),
    stageEnteredAt: timestamp("stage_entered_at", { withTimezone: true }).notNull().defaultNow(),
    assignedRecruiterMembershipId: uuid("assigned_recruiter_membership_id"),
    aiScore: numeric("ai_score", { precision: 5, scale: 2 }),
    aiScoreExplanation: jsonb("ai_score_explanation"),
    aiScoredAt: timestamp("ai_scored_at", { withTimezone: true }),
    knockoutPassed: boolean("knockout_passed"),
    knockoutEvaluatedAt: timestamp("knockout_evaluated_at", { withTimezone: true }),
    knockoutFailures: jsonb("knockout_failures"),
    // HROPS-02 — the candidate's expected salary, captured per-application (a
    // single candidate can carry different expectations across reqs). INR paise
    // (minor units) — matches offers.base_salary_inr_paise. Nullable: many
    // early-stage applications have no expectation captured yet, and the comp
    // desk renders an honest "no expected salary" state rather than inventing a
    // verdict. bigint for headroom, same as offers.
    expectedSalaryInrPaise: bigint("expected_salary_inr_paise", { mode: "bigint" }),
    // PC-7 (0122) — per-application screening answers. Answers IN TIME for this
    // requisition (notice / pay / location change between applications), so
    // they live here, not on the candidate. expected_salary_inr_paise above IS
    // the expected CTC; current_salary_inr_paise is its current-CTC sibling, same
    // minor-unit convention. screening_answers_source = the LAST writer:
    // candidate | recruiter | partner | import | parsed_cv (a notice period
    // pre-filled from the CV with nothing else supplied). All nullable; write
    // through apps/api/src/lib/screening-answers.ts so knockouts re-evaluate.
    noticePeriodDays: integer("notice_period_days"),
    currentSalaryInrPaise: bigint("current_salary_inr_paise", { mode: "bigint" }),
    currentLocation: text("current_location"),
    screeningAnswersSource: text("screening_answers_source"),
    screeningAnswersUpdatedAt: timestamp("screening_answers_updated_at", { withTimezone: true }),
    // Partner attribution. FKs enforced by 0113 (see header note on the
    // column-targeted SET NULL).
    sourcePartnerId: uuid("source_partner_id"),
    submittedByPartnerUserId: uuid("submitted_by_partner_user_id"),
    partnerSubmissionMetadata: jsonb("partner_submission_metadata"),
    // DEMO-SOURCES (0138) — the specific channel within `source` for tracked
    // apply links / job-board feeds ("naukri", "linkedin", …). Null otherwise.
    sourceDetail: text("source_detail"),
    triageDecisionAt: timestamp("triage_decision_at", { withTimezone: true }),
    triageDecisionReason: text("triage_decision_reason"),
    withdrawnReason: text("withdrawn_reason"),
    rejectedReason: text("rejected_reason"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uniq_applications_tenant_id_id").on(table.tenantId, table.id),
    // Hard uniqueness: a candidate can't apply to the same req twice in
    // Wave 1. Withdraw-and-reapply is a Wave 2 flow that may either lift
    // this constraint or model re-apply as a new candidate row.
    unique("uniq_applications_candidate_req").on(
      table.tenantId,
      table.candidateId,
      table.requisitionId,
    ),
    // Pipeline-view per requisition.
    index("idx_applications_req_stage").on(table.tenantId, table.requisitionId, table.currentStage),
    // Recruiter dashboard ("my pipeline by stage").
    index("idx_applications_recruiter_stage").on(
      table.tenantId,
      table.assignedRecruiterMembershipId,
      table.currentStage,
    ),
    // Candidate cross-req view ("what reqs has this candidate applied to").
    index("idx_applications_candidate").on(table.tenantId, table.candidateId),
    // Partner dashboard. Partial: only rows with a partner attribution.
    index("idx_applications_partner")
      .on(table.tenantId, table.sourcePartnerId, table.createdAt)
      .where(sql`source_partner_id IS NOT NULL`),
    // SLA breach detection — "stuck in stage X for > N hours".
    index("idx_applications_sla").on(table.tenantId, table.currentStage, table.stageEnteredAt),
    // Score-sorted shortlist. Partial: skip un-scored rows.
    index("idx_applications_ai_score")
      .on(table.tenantId, table.aiScore)
      .where(sql`ai_score IS NOT NULL`),
    // Compound FKs — domain-table convention.
    foreignKey({
      columns: [table.tenantId, table.candidateId],
      foreignColumns: [candidates.tenantId, candidates.id],
      name: "fk_applications_candidate",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.tenantId, table.requisitionId],
      foreignColumns: [requisitions.tenantId, requisitions.id],
      name: "fk_applications_requisition",
    }).onDelete("restrict"),
    foreignKey({
      columns: [table.tenantId, table.assignedRecruiterMembershipId],
      foreignColumns: [tenantUserMemberships.tenantId, tenantUserMemberships.id],
      name: "fk_applications_assigned_recruiter",
    }).onDelete("set null"),
    // 0113 — partner attribution. The applied SQL narrows SET NULL to the
    // partner column only (PG15+ syntax drizzle's helper can't express).
    foreignKey({
      columns: [table.tenantId, table.sourcePartnerId],
      foreignColumns: [partnerOrgs.tenantId, partnerOrgs.id],
      name: "fk_applications_source_partner",
    }).onDelete("set null"),
    foreignKey({
      columns: [table.tenantId, table.submittedByPartnerUserId],
      foreignColumns: [partnerUsers.tenantId, partnerUsers.id],
      name: "fk_applications_submitted_by_partner_user",
    }).onDelete("set null"),
    // PC-7 (0122) — screening-answer guards.
    check(
      "applications_notice_period_days_check",
      sql`${table.noticePeriodDays} IS NULL OR (${table.noticePeriodDays} >= 0 AND ${table.noticePeriodDays} <= 365)`,
    ),
    check(
      "applications_current_salary_check",
      sql`${table.currentSalaryInrPaise} IS NULL OR ${table.currentSalaryInrPaise} >= 0`,
    ),
    check(
      "applications_current_location_check",
      sql`${table.currentLocation} IS NULL OR char_length(${table.currentLocation}) <= 200`,
    ),
    check(
      "applications_screening_answers_source_check",
      sql`${table.screeningAnswersSource} IS NULL OR ${table.screeningAnswersSource} IN ('candidate', 'recruiter', 'partner', 'import', 'parsed_cv')`,
    ),
    pgPolicy("tenant_isolation", {
      as: "permissive",
      for: "all",
      to: ["authenticated"],
      using: sql`tenant_id = current_tenant_id()`,
      withCheck: sql`tenant_id = current_tenant_id()`,
    }),
  ],
).enableRLS();

export type Application = typeof applications.$inferSelect;
export type NewApplication = typeof applications.$inferInsert;
