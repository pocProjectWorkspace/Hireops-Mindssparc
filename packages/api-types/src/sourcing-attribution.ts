import { z } from "zod";

/**
 * SRC-A3 — "found on": which board a sourced CV came from.
 *
 * The recruiter (tenant or partner) runs the search from the requisition's
 * sourcing brief on their OWN Naukri Resdex / LinkedIn Recruiter seat and
 * brings the CV back through the existing intake. The board is stored on
 * `applications.source_detail` (migration 0138, `^[a-z0-9_]{1,40}$`), so no
 * DDL is needed for the value itself. The licence holder is whoever ran the
 * search: `applications.source_partner_id` set = that partner org, otherwise
 * the tenant.
 */

export const SOURCING_FOUND_ON = ["naukri_resdex", "linkedin_recruiter"] as const;
export const sourcingFoundOnSchema = z.enum(SOURCING_FOUND_ON);
export type SourcingFoundOn = z.infer<typeof sourcingFoundOnSchema>;

export const SOURCING_FOUND_ON_LABELS: Record<SourcingFoundOn, string> = {
  naukri_resdex: "Naukri Resdex",
  linkedin_recruiter: "LinkedIn Recruiter",
};

export function isSourcingFoundOn(value: unknown): value is SourcingFoundOn {
  return typeof value === "string" && (SOURCING_FOUND_ON as readonly string[]).includes(value);
}

/** Label for a found-on key, or null when the key is not a found-on value. */
export function sourcingFoundOnLabel(key: string | null | undefined): string | null {
  return isSourcingFoundOn(key) ? SOURCING_FOUND_ON_LABELS[key] : null;
}

/* ───────────────────────────── counts ───────────────────────────── */

const count = z.number().int().nonnegative();

export const foundOnCountsSchema = z.object({
  naukri_resdex: count,
  linkedin_recruiter: count,
});
export type FoundOnCounts = z.infer<typeof foundOnCountsSchema>;

export function emptyFoundOnCounts(): FoundOnCounts {
  return { naukri_resdex: 0, linkedin_recruiter: 0 };
}

/** One licence holder's counts on a requisition (tenant-side view). */
export const foundOnHolderCountsSchema = z.object({
  /** `tenant` = the tenant's own recruiters; `partner` = one partner org. */
  holder: z.enum(["tenant", "partner"]),
  partnerOrgId: z.string().uuid().nullable(),
  /** Partner org name; null for the tenant. */
  name: z.string().nullable(),
  counts: foundOnCountsSchema,
  total: count,
});
export type FoundOnHolderCounts = z.infer<typeof foundOnHolderCountsSchema>;

export const getRequisitionFoundOnCountsInputSchema = z.object({
  requisitionId: z.string().uuid(),
});
export type GetRequisitionFoundOnCountsInput = z.infer<
  typeof getRequisitionFoundOnCountsInputSchema
>;

export const requisitionFoundOnCountsSchema = z.object({
  requisitionId: z.string().uuid(),
  /** Tenant first, then partner orgs by name. Holders with nothing found are omitted. */
  holders: z.array(foundOnHolderCountsSchema),
  totals: foundOnCountsSchema,
});
export type RequisitionFoundOnCounts = z.infer<typeof requisitionFoundOnCountsSchema>;

/** One grouped row as the count query returns it. */
export interface FoundOnCountRow {
  sourceDetail: string | null;
  sourcePartnerId: string | null;
  partnerName: string | null;
  n: number;
}

/**
 * Grouped rows → per-holder counts. Rows whose source_detail is not a
 * found-on value are ignored, so the query can stay simple and a stray value
 * (a tracked apply-link key, a typo) never shows up as a board.
 */
export function groupFoundOnCounts(
  requisitionId: string,
  rows: readonly FoundOnCountRow[],
): RequisitionFoundOnCounts {
  const byHolder = new Map<string, FoundOnHolderCounts>();
  const totals = emptyFoundOnCounts();
  for (const r of rows) {
    if (!isSourcingFoundOn(r.sourceDetail) || !(r.n > 0)) continue;
    const key = r.sourcePartnerId ?? "";
    let h = byHolder.get(key);
    if (!h) {
      h = r.sourcePartnerId
        ? {
            holder: "partner",
            partnerOrgId: r.sourcePartnerId,
            name: r.partnerName,
            counts: emptyFoundOnCounts(),
            total: 0,
          }
        : {
            holder: "tenant",
            partnerOrgId: null,
            name: null,
            counts: emptyFoundOnCounts(),
            total: 0,
          };
      byHolder.set(key, h);
    }
    h.counts[r.sourceDetail] += r.n;
    h.total += r.n;
    totals[r.sourceDetail] += r.n;
  }
  const holders = [...byHolder.values()].sort((a, b) => {
    if (a.holder !== b.holder) return a.holder === "tenant" ? -1 : 1;
    return (a.name ?? "").localeCompare(b.name ?? "");
  });
  return { requisitionId, holders, totals };
}

/* ───────────────────────────── partner portal ───────────────────────────── */

/**
 * A partner sees ONLY their own organisation's counts on a requisition
 * assigned to them: never the tenant's, never another partner's. `.strict()`
 * so nothing else can ride along.
 */
export const partnerGetFoundOnCountsInputSchema = z.object({
  requisitionId: z.string().uuid(),
});
export type PartnerGetFoundOnCountsInput = z.infer<typeof partnerGetFoundOnCountsInputSchema>;

export const partnerGetFoundOnCountsOutputSchema = z
  .object({
    /** False when the tenant does not have the `sourcing` module. */
    available: z.boolean(),
    counts: foundOnCountsSchema.strict(),
  })
  .strict();
export type PartnerGetFoundOnCountsOutput = z.infer<typeof partnerGetFoundOnCountsOutputSchema>;

/** Grouped (source_detail, n) rows already filtered to one partner org → counts. */
export function toPartnerFoundOnCounts(
  rows: readonly { sourceDetail: string | null; n: number }[],
): FoundOnCounts {
  const out = emptyFoundOnCounts();
  for (const r of rows) {
    if (isSourcingFoundOn(r.sourceDetail) && r.n > 0) out[r.sourceDetail] += r.n;
  }
  return out;
}
