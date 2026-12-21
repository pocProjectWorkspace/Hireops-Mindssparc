/**
 * SRC-A4 — the partner portal's reads over its OWN bulk CV batches.
 *
 * Org isolation: bulk_cv_batches / bulk_cv_items carry only the tenant
 * isolation RLS policy, so — like every partner table (trpc-core.ts) — the
 * explicit `partner_org_id = <caller's org>` predicate is load-bearing. A
 * tenant batch has partner_org_id NULL and so can never match; another org's
 * batch has a different id. Both read as "not found".
 *
 * Every stored row is turned into partner-facing wording by the pure
 * toPartnerBulkItemView (@hireops/api-types): raw failure text never leaves
 * the API, and a file blocked by another org's claim says only how many days
 * ago the candidate was submitted.
 */

import { and, desc, eq, inArray } from "drizzle-orm";
import {
  bulkCvBatches,
  bulkCvItems,
  candidates,
  partnerAssignments,
  persons,
  type TenantBoundDb,
} from "@hireops/db";
import {
  countPartnerBulkResults,
  toPartnerBulkItemView,
  type BulkCvItemStatus,
  type PartnerBulkBatchSummary,
  type PartnerBulkItemRow,
} from "@hireops/api-types";

interface PartnerBatchRow {
  id: string;
  requisitionId: string;
  createdAt: Date;
  sourceDetail: string | null;
}

const batchCols = {
  id: bulkCvBatches.id,
  requisitionId: bulkCvBatches.requisitionId,
  createdAt: bulkCvBatches.createdAt,
  sourceDetail: bulkCvBatches.sourceDetail,
};

async function summarise(
  db: TenantBoundDb,
  tenantId: string,
  rows: PartnerBatchRow[],
): Promise<PartnerBulkBatchSummary[]> {
  if (rows.length === 0) return [];
  const items = await db
    .select({
      batchId: bulkCvItems.batchId,
      status: bulkCvItems.status,
      outcomeDetail: bulkCvItems.outcomeDetail,
      failureReason: bulkCvItems.failureReason,
    })
    .from(bulkCvItems)
    .where(
      and(
        eq(bulkCvItems.tenantId, tenantId),
        inArray(
          bulkCvItems.batchId,
          rows.map((r) => r.id),
        ),
      ),
    );
  const byBatch = new Map<
    string,
    { result: ReturnType<typeof toPartnerBulkItemView>["result"] }[]
  >();
  for (const i of items) {
    const list = byBatch.get(i.batchId) ?? [];
    list.push({
      result: toPartnerBulkItemView({
        status: i.status as BulkCvItemStatus,
        outcomeDetail: i.outcomeDetail,
        failureReason: i.failureReason,
      }).result,
    });
    byBatch.set(i.batchId, list);
  }
  return rows.map((r) => {
    const counts = countPartnerBulkResults(byBatch.get(r.id) ?? []);
    return {
      id: r.id,
      requisitionId: r.requisitionId,
      createdAt: r.createdAt.toISOString(),
      foundOn: r.sourceDetail,
      counts,
      done: counts.pending === 0,
    };
  });
}

/**
 * This org's batches on one requisition, newest first. The caller has
 * already checked the requisition is actively assigned to the org.
 */
export async function listPartnerBatchesForRequisition(
  db: TenantBoundDb,
  tenantId: string,
  partnerOrgId: string,
  requisitionId: string,
  limit = 20,
): Promise<PartnerBulkBatchSummary[]> {
  const rows = await db
    .select(batchCols)
    .from(bulkCvBatches)
    .where(
      and(
        eq(bulkCvBatches.tenantId, tenantId),
        eq(bulkCvBatches.partnerOrgId, partnerOrgId),
        eq(bulkCvBatches.requisitionId, requisitionId),
      ),
    )
    .orderBy(desc(bulkCvBatches.createdAt))
    .limit(limit);
  return summarise(db, tenantId, rows);
}

/**
 * One of this org's batches + its files, or null when the id is not this
 * org's batch (a tenant batch, another org's, unknown) or its requisition is
 * no longer actively assigned to the org. The caller answers NOT_FOUND for
 * every null: the partner learns nothing about batches that are not theirs.
 */
export async function getPartnerBatchWithItems(
  db: TenantBoundDb,
  tenantId: string,
  partnerOrgId: string,
  batchId: string,
): Promise<{ batch: PartnerBulkBatchSummary; items: PartnerBulkItemRow[] } | null> {
  const [row] = await db
    .select(batchCols)
    .from(bulkCvBatches)
    .innerJoin(
      partnerAssignments,
      and(
        eq(partnerAssignments.tenantId, bulkCvBatches.tenantId),
        eq(partnerAssignments.requisitionId, bulkCvBatches.requisitionId),
        eq(partnerAssignments.partnerOrgId, partnerOrgId),
        eq(partnerAssignments.status, "active"),
      ),
    )
    .where(
      and(
        eq(bulkCvBatches.tenantId, tenantId),
        eq(bulkCvBatches.id, batchId),
        eq(bulkCvBatches.partnerOrgId, partnerOrgId),
      ),
    )
    .limit(1);
  if (!row) return null;
  const [batch] = await summarise(db, tenantId, [row]);
  if (!batch) return null;

  const items = await db
    .select({
      id: bulkCvItems.id,
      fileName: bulkCvItems.fileName,
      status: bulkCvItems.status,
      outcomeDetail: bulkCvItems.outcomeDetail,
      failureReason: bulkCvItems.failureReason,
      candidateName: persons.fullName,
      updatedAt: bulkCvItems.updatedAt,
    })
    .from(bulkCvItems)
    .leftJoin(
      candidates,
      and(
        eq(candidates.tenantId, bulkCvItems.tenantId),
        eq(candidates.id, bulkCvItems.candidateId),
      ),
    )
    .leftJoin(
      persons,
      and(eq(persons.tenantId, candidates.tenantId), eq(persons.id, candidates.personId)),
    )
    .where(and(eq(bulkCvItems.tenantId, tenantId), eq(bulkCvItems.batchId, batchId)))
    .orderBy(bulkCvItems.createdAt, bulkCvItems.fileName);

  return {
    batch,
    items: items.map((i) => {
      const view = toPartnerBulkItemView({
        status: i.status as BulkCvItemStatus,
        outcomeDetail: i.outcomeDetail,
        failureReason: i.failureReason,
      });
      // A name only for a file that is (now) this org's own submission. The
      // drain links a candidate only on those outcomes; this is belt and
      // braces so a blocked file can never surface someone's name.
      const own = view.result === "submitted" || view.result === "already_yours";
      return {
        id: i.id,
        fileName: i.fileName,
        status: i.status as BulkCvItemStatus,
        result: view.result,
        message: view.message,
        candidateName: own ? (i.candidateName ?? null) : null,
        updatedAt: i.updatedAt.toISOString(),
      };
    }),
  };
}
