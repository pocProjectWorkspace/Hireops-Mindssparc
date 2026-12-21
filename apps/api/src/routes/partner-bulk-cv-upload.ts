/**
 * POST /api/upload/partner-bulk-cv — SRC-A4, a partner submits several CVs
 * for one requisition assigned to their org.
 *
 * Multipart fields:
 *   requisitionId          required
 *   batchId                optional — continue this user's batch (the portal
 *                          sends a selection as a few requests)
 *   consentAttested        "true" ┐ required when creating a batch: the same
 *   ownershipAcknowledged  "true" │ consent + ownership attestation a single
 *   consentVersion         1–40   ┘ submission carries, given once per batch
 *   foundOn                optional, batch creation only (SRC-A3)
 *   files                  one or more PDF / DOCX / .zip files
 *
 * Auth: mounted under optionalAuth like the rest of /api/upload. The partner
 * is resolved by resolvePartnerIdentity — the SAME lookup partnerProcedure
 * runs (active partner_users row, active tenant, `partner_portal` module) —
 * and module `sourcing` must be on. The requisition must be ACTIVELY assigned
 * to the caller's org (403 requisition_not_assigned, partnerSubmitCandidate's
 * rule) and in an accepting status (409).
 *
 * Limits: the tenant bulk route's file types (PDF / DOCX, or a .zip of them —
 * expandUpload) and per-file / per-batch byte caps (resolveTenantBulkCvLimits),
 * and at most PARTNER_BULK_CV_MAX_FILES (50) files per batch (lower if the
 * tenant's own bulk cap is lower). Over the cap the request is refused (413).
 *
 * Shape follows the tenant route: storage writes outside any transaction, then
 * ONE short tenant-bound transaction under the partner's synthetic claims
 * (RLS + audit attributed to the partner's auth user) for the batch + items.
 * Each file is decided later by the bulk-CV drain through the single-submit
 * decision (lib/partner-submission.ts).
 */

import { Hono } from "hono";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import {
  bulkCvBatches,
  bulkCvItems,
  sql as poolSql,
  withTenantContext,
  type NewBulkCvItem,
} from "@hireops/db";
import {
  PARTNER_BULK_CV_MAX_FILES,
  parseFoundOnField,
  parsePartnerBulkAttestation,
  partnerBulkCvUploadResponseSchema,
  partnerBulkFitsCap,
  type PartnerBulkCvUploadResponse,
} from "@hireops/api-types";
import type { OptionalAuthVars } from "../middleware/optional-auth";
import { isModuleEnabled } from "../lib/platform/tenant-access";
import { resolvePartnerIdentity } from "../lib/partner-identity";
import { getStorageClient } from "../lib/storage";
import { countsForBatches, emptyCounts } from "../lib/bulk-cv/read";
import { expandUpload, type AcceptedCv, type UploadedFile } from "../lib/bulk-cv/expand";
import {
  loadTenantAcceptingStatuses,
  BULK_CV_MAX_ZIP_ENTRIES,
  resolveTenantBulkCvLimits,
} from "../lib/bulk-cv/policy";
import { mapLimit, safeStorageName } from "./bulk-cv-upload";

const UUID_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Parallel storage writes per request. */
const STORAGE_PUT_CONCURRENCY = 4;

export const partnerBulkCvUploadRoutes = new Hono<{ Variables: OptionalAuthVars }>();

partnerBulkCvUploadRoutes.post("/", async (c) => {
  const { userId, log, requestId } = c.var;
  if (!userId) return c.json({ error: "unauthorized" }, 401);

  const identity = await resolvePartnerIdentity(poolSql, userId);
  if (!identity.ok) return c.json({ error: "forbidden", reason: identity.reason }, 403);
  const { partner, claims } = identity;
  const { tenantId, partnerOrgId, partnerUserId } = partner;
  if (!(await isModuleEnabled(poolSql, tenantId, "sourcing"))) {
    return c.json({ error: "forbidden", reason: "module_disabled:sourcing" }, 403);
  }

  let body: Record<string, string | File | (string | File)[]>;
  try {
    body = await c.req.parseBody({ all: true });
  } catch {
    return c.json({ error: "invalid_form" }, 400);
  }
  const field = (k: string): string | null => {
    const v = body[k];
    return typeof v === "string" ? v : null;
  };
  const requisitionId = field("requisitionId");
  const batchIdIn = field("batchId");
  if (!requisitionId || !UUID_SHAPE.test(requisitionId)) {
    return c.json({ error: "invalid_requisition_id" }, 400);
  }
  if (batchIdIn !== null && !UUID_SHAPE.test(batchIdIn)) {
    return c.json({ error: "invalid_batch_id" }, 400);
  }
  const rawFiles = body["files"];
  const fileList = (Array.isArray(rawFiles) ? rawFiles : rawFiles ? [rawFiles] : []).filter(
    (f): f is File => f instanceof File,
  );
  if (fileList.length === 0) return c.json({ error: "no_files" }, 400);

  // ── Assignment IS the authorization (partnerSubmitCandidate's rule), on the
  //    service-role pool with explicit tenant + org predicates. ──
  const [assigned] = await poolSql<{ status: string }[]>`
    SELECT r.status
    FROM public.partner_assignments pa
    JOIN public.requisitions r ON r.tenant_id = pa.tenant_id AND r.id = pa.requisition_id
    WHERE pa.tenant_id = ${tenantId} AND pa.partner_org_id = ${partnerOrgId}
      AND pa.requisition_id = ${requisitionId} AND pa.status = 'active'
    LIMIT 1
  `;
  if (!assigned) return c.json({ error: "requisition_not_assigned" }, 403);
  if (!(await loadTenantAcceptingStatuses(tenantId)).has(assigned.status)) {
    return c.json({ error: "requisition_not_accepting", status: assigned.status }, 409);
  }

  const limits = await resolveTenantBulkCvLimits(tenantId);
  const maxFiles = Math.min(PARTNER_BULK_CV_MAX_FILES, limits.maxFilesPerBatch);

  // ── Existing batch (continuation): this org's, this req, this user. ──
  let existingCount = 0;
  let existingBytes = 0;
  const existingChecksums = new Set<string>();
  let attestation: { consentVersion: string } | null = null;
  let foundOn: string | null = null;
  if (batchIdIn) {
    const [batch] = await poolSql<
      { requisition_id: string; submitted_by_partner_user_id: string | null }[]
    >`
      SELECT requisition_id, submitted_by_partner_user_id::text AS submitted_by_partner_user_id
      FROM public.bulk_cv_batches
      WHERE tenant_id = ${tenantId} AND id = ${batchIdIn} AND partner_org_id = ${partnerOrgId}
      LIMIT 1
    `;
    if (!batch || batch.requisition_id !== requisitionId) {
      return c.json({ error: "batch_not_found" }, 404);
    }
    if (batch.submitted_by_partner_user_id !== partnerUserId) {
      return c.json({ error: "forbidden" }, 403);
    }
    const rows = await poolSql<
      { checksum: string | null; size_bytes: string | null; status: string }[]
    >`
      SELECT checksum, size_bytes::text AS size_bytes, status FROM public.bulk_cv_items
      WHERE tenant_id = ${tenantId} AND batch_id = ${batchIdIn}
    `;
    for (const r of rows) {
      if (r.status === "skipped") continue;
      existingCount += 1;
      existingBytes += Number(r.size_bytes ?? 0);
      if (r.checksum) existingChecksums.add(r.checksum);
    }
  } else {
    // Once per batch, refused without it — the single-submit rule.
    const att = parsePartnerBulkAttestation({
      consentAttested: field("consentAttested"),
      ownershipAcknowledged: field("ownershipAcknowledged"),
      consentVersion: field("consentVersion"),
    });
    if (!att.ok) return c.json({ error: att.error }, 400);
    attestation = { consentVersion: att.consentVersion };
    const fo = parseFoundOnField(field("foundOn"));
    if (!fo.ok) return c.json({ error: fo.error }, 400);
    foundOn = fo.foundOn;
  }

  // ── Expand zips + type/size checks (pure; the tenant route's limits). ──
  const uploaded: UploadedFile[] = await Promise.all(
    fileList.map(async (f) => ({ name: f.name, data: Buffer.from(await f.arrayBuffer()) })),
  );
  const expanded = expandUpload(uploaded, {
    maxFileBytes: limits.maxFileBytes,
    remainingBytes: Math.max(0, limits.maxBatchBytes - existingBytes),
    maxZipEntries: BULK_CV_MAX_ZIP_ENTRIES,
  });

  const fresh: AcceptedCv[] = [];
  const sameFile: AcceptedCv[] = [];
  for (const cv of expanded.accepted) {
    if (existingChecksums.has(cv.checksum)) sameFile.push(cv);
    else {
      existingChecksums.add(cv.checksum);
      fresh.push(cv);
    }
  }

  if (!partnerBulkFitsCap(existingCount, fresh.length, maxFiles)) {
    return c.json(
      {
        error: "too_many_files",
        maxFilesPerBatch: maxFiles,
        alreadyInBatch: existingCount,
        inThisUpload: fresh.length,
      },
      413,
    );
  }

  const batchId = batchIdIn ?? randomUUID();

  // ── Store (outside any tx). A failed put becomes a failed, non-retryable item. ──
  const storage = getStorageClient();
  const stored = await mapLimit(fresh, STORAGE_PUT_CONCURRENCY, async (cv) => {
    const storageKey = `resumes/bulk/${batchId}/${randomUUID()}-${safeStorageName(cv.fileName)}`;
    try {
      await storage.put(storageKey, cv.data, { contentType: cv.contentType });
      return { cv, storageKey };
    } catch (err) {
      log.error(
        { err, request_id: requestId, batch_id: batchId },
        "partner-bulk-cv: storage put failed",
      );
      return { cv, storageKey: null };
    }
  });

  const itemRows: NewBulkCvItem[] = [
    ...stored.map(
      ({ cv, storageKey }): NewBulkCvItem => ({
        tenantId,
        batchId,
        requisitionId,
        fileName: cv.fileName,
        storageKey,
        contentType: cv.contentType,
        sizeBytes: cv.data.length,
        checksum: cv.checksum,
        status: storageKey ? "queued" : "failed",
        failureReason: storageKey ? null : "storage_failed",
      }),
    ),
    ...sameFile.map(
      (cv): NewBulkCvItem => ({
        tenantId,
        batchId,
        requisitionId,
        fileName: cv.fileName,
        storageKey: null,
        contentType: cv.contentType,
        sizeBytes: cv.data.length,
        checksum: cv.checksum,
        status: "duplicate",
        outcomeDetail: "same_file_in_batch",
      }),
    ),
    ...expanded.skipped.map(
      (s): NewBulkCvItem => ({
        tenantId,
        batchId,
        requisitionId,
        fileName: s.fileName.slice(0, 500),
        status: "skipped",
        failureReason: s.reason,
      }),
    ),
  ];

  // ── One short tenant-bound tx as the partner: batch (if new) + items. ──
  const counts = await withTenantContext(
    claims,
    async ({ db }) => {
      if (!batchIdIn) {
        await db.insert(bulkCvBatches).values({
          id: batchId,
          tenantId,
          requisitionId,
          uploadedByUserId: userId,
          uploadedByMembershipId: null,
          basis: "partner_attested",
          attestationVersion: attestation?.consentVersion ?? "",
          attestedAt: new Date(),
          sourceDetail: foundOn,
          partnerOrgId,
          submittedByPartnerUserId: partnerUserId,
        });
      } else {
        await db
          .update(bulkCvBatches)
          .set({ updatedAt: new Date() })
          .where(and(eq(bulkCvBatches.tenantId, tenantId), eq(bulkCvBatches.id, batchId)));
      }
      for (let i = 0; i < itemRows.length; i += 200) {
        await db.insert(bulkCvItems).values(itemRows.slice(i, i + 200));
      }
      const byBatch = await countsForBatches(db, tenantId, [batchId]);
      return byBatch.get(batchId) ?? emptyCounts();
    },
    { actorUserId: userId, requestId, source: "app" },
  );

  log.info(
    {
      batch_id: batchId,
      requisition_id: requisitionId,
      partner_org_id: partnerOrgId,
      queued: stored.filter((s) => s.storageKey).length,
      skipped: expanded.skipped.length,
      same_file: sameFile.length,
    },
    "partner-bulk-cv: upload accepted",
  );

  const out: PartnerBulkCvUploadResponse = {
    batchId,
    accepted: stored.filter((s) => s.storageKey).length,
    skipped: expanded.skipped,
    counts,
  };
  partnerBulkCvUploadResponseSchema.parse(out);
  return c.json(out);
});
