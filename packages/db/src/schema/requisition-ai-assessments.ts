import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  integer,
  jsonb,
  timestamp,
  unique,
  foreignKey,
  check,
  pgPolicy,
} from "drizzle-orm/pg-core";
import { tenants } from "./tenants";
import { requisitions } from "./requisitions";
import { tenantUserMemberships } from "./tenant-user-memberships";

/**
 * requisition_ai_assessments — the AI assessment set up for ONE requisition
 * (migration 0139): the question set every candidate answers, approved once by
 * a named person, plus the CV-screening cut-off used to pick who is sent it.
 *
 * `ai_interview_sessions.questions` holds a frozen COPY per candidate, so an
 * edit here only affects rounds sent afterwards.
 *
 * The cut-off chooses who is offered the round. It never rejects anyone, and
 * answers carry no score — see ai_interview_sessions.
 */
export const requisitionAiAssessments = pgTable(
  "requisition_ai_assessments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    requisitionId: uuid("requisition_id").notNull(),

    status: text("status").notNull().default("draft"),
    /** { technical, communication, aptitude } — how many of each. */
    mix: jsonb("mix").notNull(),
    /** Ordered [{ key, prompt, rubricKey, category }]. */
    questions: jsonb("questions").notNull().default([]),

    /** NULL = that cut-off is not used. */
    cutoffAiScore: integer("cutoff_ai_score"),
    cutoffMustHavePct: integer("cutoff_must_have_pct"),

    /**
     * Minutes a candidate has once they start (0141). Copied onto each
     * session at send time, so a change only affects later sends. Editing it
     * does not re-open question approval.
     */
    timeLimitMinutes: integer("time_limit_minutes").notNull().default(30),

    approvedByMembershipId: uuid("approved_by_membership_id"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),

    /** Provenance of the last AI draft; null when written by hand. */
    model: text("model"),
    promptVersion: text("prompt_version"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uniq_requisition_ai_assessments_tenant_id_id").on(table.tenantId, table.id),
    unique("uniq_requisition_ai_assessments_per_requisition").on(
      table.tenantId,
      table.requisitionId,
    ),
    check("requisition_ai_assessments_status_check", sql`${table.status} IN ('draft', 'approved')`),
    check(
      "requisition_ai_assessments_questions_array_check",
      sql`jsonb_typeof(${table.questions}) = 'array'`,
    ),
    check(
      "requisition_ai_assessments_cutoff_check",
      sql`(${table.cutoffAiScore} IS NULL OR ${table.cutoffAiScore} BETWEEN 1 AND 100)
		AND (${table.cutoffMustHavePct} IS NULL OR ${table.cutoffMustHavePct} BETWEEN 1 AND 100)`,
    ),
    check(
      "requisition_ai_assessments_time_limit_check",
      sql`${table.timeLimitMinutes} BETWEEN 5 AND 180`,
    ),
    check(
      "requisition_ai_assessments_approval_check",
      sql`${table.status} = 'draft'
		OR (${table.approvedByMembershipId} IS NOT NULL AND ${table.approvedAt} IS NOT NULL AND ${table.questions} <> '[]'::jsonb)`,
    ),
    foreignKey({
      columns: [table.tenantId, table.requisitionId],
      foreignColumns: [requisitions.tenantId, requisitions.id],
      name: "fk_requisition_ai_assessments_requisition",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tenantId, table.approvedByMembershipId],
      foreignColumns: [tenantUserMemberships.tenantId, tenantUserMemberships.id],
      name: "fk_requisition_ai_assessments_approved_by",
    }).onDelete("restrict"),
    pgPolicy("tenant_isolation", {
      as: "permissive",
      for: "all",
      to: ["authenticated"],
      using: sql`tenant_id = current_tenant_id()`,
      withCheck: sql`tenant_id = current_tenant_id()`,
    }),
  ],
).enableRLS();

export type RequisitionAiAssessment = typeof requisitionAiAssessments.$inferSelect;
