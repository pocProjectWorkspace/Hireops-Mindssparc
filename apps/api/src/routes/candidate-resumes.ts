/**
 * Candidate CV view (DEMO-CV) — lets a recruiter open the CV a candidate
 * actually sent. One authenticated route:
 *
 *   GET /api/candidate-resumes/:candidateId
 *     Streams `candidates.current_resume_url` (an opaque storage key written by
 *     the public resume upload or the bulk CV upload) back through the API,
 *     `inline` so the portal can render it in a viewer. Never a public or signed
 *     storage URL — every read is proxied, RLS-scoped and authorised. A CV is
 *     PII, so every read writes a `pii_access_log` row before the bytes leave
 *     (PII-01), the same discipline as the document downloads.
 *
 * A legacy value that is a URL rather than a storage key (old seed rows) has no
 * blob behind it and answers 404 `no_resume`, which the viewer renders as
 * "no CV file on record".
 */

import { Hono } from "hono";
import { and, eq } from "drizzle-orm";
import { candidates, recordPiiAccess } from "@hireops/db";
import type { TenantContextVars } from "../middleware/tenant-context";
import { getStorageClient, StorageError, StorageNotFoundError } from "../lib/storage";

export const candidateResumeRoutes = new Hono<{ Variables: TenantContextVars }>();

/** Roles that may open a CV — the people who already see the candidate drawer. */
const RESUME_ROLES = new Set([
  "admin",
  "recruiter",
  "hiring_manager",
  "panel_member",
  "hr_ops",
  "hr_head",
]);

const EXT_CONTENT_TYPE: Record<string, string> = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
};

candidateResumeRoutes.get("/:candidateId", async (c) => {
  const candidateId = c.req.param("candidateId");
  const roles = (c.var.roles ?? []) as string[];
  if (!roles.some((r) => RESUME_ROLES.has(r))) {
    return c.json({ error: "forbidden" }, 403);
  }

  // RLS-scoped read via the tenant-bound tx — a cross-tenant id resolves to no
  // row (404), never a leak.
  const [row] = await c.var.db
    .select({
      id: candidates.id,
      tenantId: candidates.tenantId,
      resumeKey: candidates.currentResumeUrl,
    })
    .from(candidates)
    .where(and(eq(candidates.tenantId, c.var.tenantId), eq(candidates.id, candidateId)))
    .limit(1);

  if (!row || !row.resumeKey || /^https?:\/\//i.test(row.resumeKey)) {
    return c.json({ error: "no_resume" }, 404);
  }

  recordPiiAccess({
    tenantId: row.tenantId,
    actorUserId: c.var.userId,
    actorLabel: "user",
    entityType: "candidate_resume",
    entityId: row.id,
    fieldsAccessed: ["candidates.current_resume_url"],
    reason: "view_candidate_resume",
    requestId: c.var.requestId,
  });

  let object: Awaited<ReturnType<ReturnType<typeof getStorageClient>["get"]>>;
  try {
    object = await getStorageClient().get(row.resumeKey);
  } catch (err) {
    if (err instanceof StorageNotFoundError) {
      return c.json({ error: "no_resume" }, 404);
    }
    if (err instanceof StorageError) {
      c.var.log.error({ err, candidateId }, "candidate resume storage get failed");
      return c.json({ error: "download_failed" }, 500);
    }
    throw err;
  }

  const baseName = row.resumeKey.split("/").pop() ?? `cv-${row.id}`;
  const ext = baseName.split(".").pop()?.toLowerCase() ?? "";
  const contentType = object.contentType ?? EXT_CONTENT_TYPE[ext] ?? "application/octet-stream";
  const fileName = baseName.replace(/^[0-9a-f-]{36}-/i, "").replace(/["\\]/g, "_");
  return c.body(new Uint8Array(object.buffer), 200, {
    "Content-Type": contentType,
    "Content-Disposition": `inline; filename="${fileName}"`,
    "Content-Length": String(object.buffer.length),
    "Cache-Control": "private, no-store",
  });
});
