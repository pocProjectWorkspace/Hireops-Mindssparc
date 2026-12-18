import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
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
 * requisition_sourcing_briefs — the search spec for ONE requisition (migration
 * 0140, SRC-A1): titles, must-have skills with synonyms, experience,
 * locations and companies to target or skip. AI drafts it from the JD and a
 * person can edit it. The Naukri Resdex / LinkedIn Recruiter search strings
 * are derived from `spec` in code (api-types) and never stored.
 *
 * The recruiter runs the search under their own job-board seat: HireOps
 * stores no board login, and a brief contacts nobody, so there is no
 * approval gate.
 */
export const requisitionSourcingBriefs = pgTable(
  "requisition_sourcing_briefs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    requisitionId: uuid("requisition_id").notNull(),

    /** sourcingSpecSchema (api-types requisition-sourcing-brief.ts). */
    spec: jsonb("spec").notNull(),

    /** Provenance of the last AI draft; null when written by hand. */
    model: text("model"),
    promptVersion: text("prompt_version"),
    /** Who last saved it by hand; null when the last write was an AI draft. */
    editedByMembershipId: uuid("edited_by_membership_id"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    unique("uniq_requisition_sourcing_briefs_tenant_id_id").on(table.tenantId, table.id),
    unique("uniq_requisition_sourcing_briefs_per_requisition").on(
      table.tenantId,
      table.requisitionId,
    ),
    check(
      "requisition_sourcing_briefs_spec_object_check",
      sql`jsonb_typeof(${table.spec}) = 'object'`,
    ),
    foreignKey({
      columns: [table.tenantId, table.requisitionId],
      foreignColumns: [requisitions.tenantId, requisitions.id],
      name: "fk_requisition_sourcing_briefs_requisition",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tenantId, table.editedByMembershipId],
      foreignColumns: [tenantUserMemberships.tenantId, tenantUserMemberships.id],
      name: "fk_requisition_sourcing_briefs_edited_by",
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

export type RequisitionSourcingBrief = typeof requisitionSourcingBriefs.$inferSelect;
