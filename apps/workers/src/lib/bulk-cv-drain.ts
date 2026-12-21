/**
 * PC-2 — drains queued bulk_cv_items: stored CV → parsed → candidate +
 * application on the batch's requisition (or a duplicate / failure with a
 * reason the recruiter can act on).
 *
 * Per claimed item:
 *   1. The requisition must still accept candidates (approved / posted) —
 *      a req closed mid-batch stops creating applications ('failed',
 *      requisition_not_accepting; retryable once it is reopened).
 *   2. Parse the stored CV with the SAME parser + wrapper the partner path
 *      uses (`parseStoredResume`, @hireops/api/application-ingest). Done
 *      OUTSIDE any transaction — it is a model call.
 *        - storage object gone          → 'failed' file_missing (terminal)
 *        - other storage error          → retry with backoff
 *        - parse_failed (no text / the
 *          parser gave up)              → retry, then 'failed' unreadable_cv
 *        - no email AND no phone        → 'failed' no_contact_details (we
 *          cannot dedup, and could not contact the person anyway)
 *   3. In ONE tenant-bound transaction impersonating the uploader (so RLS
 *      applies and audit_logs attribute the rows to the human who uploaded):
 *        - advisory-lock the normalised email/phone so two files for the same
 *          person in one batch cannot both create a person
 *        - person by normalised email, then phone (`findPersonByContact` —
 *          the partner path's lookup)
 *        - person already has an application on THIS req → 'duplicate'
 *          (already_on_requisition), linked to the existing candidate
 *        - otherwise create the person if new, then `ingestApplication` —
 *          the shared core (knockouts, candidate upsert, application upsert,
 *          ai_score_outbox enqueue) → 'created' (new_candidate |
 *          existing_candidate)
 *        - a candidate_dedup_attempts row (attempted_by_membership_id = the
 *          uploader; metadata carries the batch + item ids)
 *        - the item row's terminal state
 *
 * SRC-A3: a batch's `source_detail` ("found on") is passed to the ingest as
 * the new application's source_detail.
 *
 * SRC-A4 — PARTNER batches (bulk_cv_batches.partner_org_id set, 0142). Steps
 * 1–2 are the same (plus: the submitting partner user must still be active —
 * 'failed' partner_access_revoked). Step 3 is NOT the recruiter path: the
 * file goes through the single partner submission's decision
 * (@hireops/api/partner-submission — assignment, accepting status,
 * cooling-off, ownership claim, dedup row, receipt), inside ONE tenant-bound
 * transaction that impersonates the SUBMITTING PARTNER USER with the
 * synthetic claims partnerProcedure builds ({sub: their auth user id, tid,
 * tenant_slug, roles: [their partner role]}) — never a tenant recruiter. That
 * transaction can do exactly what the same partner's single submission can.
 * Outcome → item row via partnerBulkItemFromOutcome; a refusal (cooling-off,
 * claimed concurrently, requisition no longer accepting / assigned) rolls
 * the transaction back and the item goes 'failed' with that reason. The
 * partner receipt email is sent per submitted candidate, exactly as single
 * submit sends it (same template, same per-application dedup key).
 *
 * NO candidate email is sent from here, by design — these people did not
 * apply. (The public apply path's "application received" email lives in
 * submitApplication, not in the shared core.) A new candidate row carries
 * NO consent stamp (consent_granted_at / consent_version NULL); the
 * processing basis is the uploader's attestation on bulk_cv_batches.
 *
 * Shape follows ai-interview-evidence-drain: lease-bounded claim via
 * UPDATE … WHERE id IN (SELECT … FOR UPDATE SKIP LOCKED), attempt cap,
 * exponential backoff via lease_expires_at as not-before, exhausted leases
 * retired. One difference: claimed items are processed CONCURRENTLY (the
 * batch size IS the concurrency), because each item is dominated by one
 * parser model call and a 400-CV drop processed one at a time would take
 * hours. See BULK_CV_DRAIN_CONCURRENCY.
 */

import { randomUUID } from "node:crypto";
import {
  candidateDedupAttempts,
  drizzleSql,
  persons,
  sql as poolSql,
  withTenantContext,
  type TenantBoundDb,
} from "@hireops/db";
import type { Logger } from "@hireops/observability";
import { and, eq } from "drizzle-orm";
import {
  findApplicationForPersonOnRequisition,
  findPersonByContact,
  ingestApplication,
  normaliseEmail,
  normalisePhone,
  parseStoredResume,
  resolvePhoneCountry,
  type ResumeParser,
} from "@hireops/api/application-ingest";
import { loadTenantAcceptingStatuses } from "@hireops/api/bulk-cv/policy";
import {
  decidePartnerSubmission,
  enqueuePartnerSubmissionReceived,
  PartnerSubmissionRefusal,
} from "@hireops/api/partner-submission";
import { StorageNotFoundError } from "@hireops/api/storage";
import {
  isSourcingFoundOn,
  partnerBulkItemFromOutcome,
  partnerBulkRefusalReason,
} from "@hireops/api-types";
import { moduleNotDisabledSql, tenantGateSql } from "./tenant-gate";

/** Attempts before a row goes terminal. */
export const BULK_CV_ATTEMPT_CAP = 3;

/** A claim is in flight for this long. One parse call is ~5–30 s. */
export const BULK_CV_LEASE_MS = 5 * 60_000;

/** Retry backoff base: attempt n waits BASE × 2^(n-1). */
const RETRY_BACKOFF_BASE_MS = 30_000;

/**
 * Items claimed AND parsed in parallel per pass. Each is one resume-parse
 * model call (see the throughput note in the PC-2 hand-back). Overridable via
 * BULK_CV_DRAIN_CONCURRENCY so a deploy can raise it against its provider's
 * rate limit without a code change; garbage falls back to the default.
 */
export const DEFAULT_BULK_CV_CONCURRENCY = 4;

export function bulkCvDrainConcurrency(): number {
  const raw = Number(process.env.BULK_CV_DRAIN_CONCURRENCY);
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_BULK_CV_CONCURRENCY;
  return Math.min(16, Math.floor(raw));
}

export interface BulkCvDrainOpts {
  log: Logger;
  batchSize?: number;
  workerId?: string;
  /** Test seam — replaces the resume parser. */
  parser?: ResumeParser;
}

export interface BulkCvDrainResult {
  claimed: number;
  created: number;
  duplicate: number;
  failed: number;
  retried: number;
  retired: number;
}

interface ClaimedItem {
  id: string;
  tenant_id: string;
  batch_id: string;
  requisition_id: string;
  storage_key: string | null;
  file_name: string;
  attempt_count: number;
}

interface BatchInfo {
  uploaded_by_user_id: string;
  uploaded_by_membership_id: string | null;
  tenant_slug: string;
  /** SRC-A3 "found on" (0142). */
  source_detail: string | null;
  attestation_version: string;
  /** SRC-A4 — set on a partner batch only (0142). */
  partner_org_id: string | null;
  submitted_by_partner_user_id: string | null;
  /** The submitting partner user, re-read now (null when not a partner batch). */
  partner_active: boolean | null;
  partner_role: string | null;
  partner_full_name: string | null;
  partner_email: string | null;
}

/**
 * A known, recruiter-readable failure. `terminal` = no retry can change it
 * (the item goes straight to 'failed'); otherwise it is retried with backoff
 * and the reason is kept if the cap is reached.
 */
class ItemError extends Error {
  constructor(
    public readonly reason: string,
    public readonly terminal: boolean,
  ) {
    super(reason);
    this.name = "ItemError";
  }
}

type Outcome = "created" | "duplicate";

export async function drainBulkCvOnce(opts: BulkCvDrainOpts): Promise<BulkCvDrainResult> {
  const batchSize = opts.batchSize ?? bulkCvDrainConcurrency();
  const workerId = opts.workerId ?? `bulk-cv-${randomUUID().slice(0, 8)}`;
  const log = opts.log;

  const retired = await retireExhaustedLeases(log);

  const rows = await poolSql<ClaimedItem[]>`
    UPDATE public.bulk_cv_items
    SET status = 'parsing',
        attempt_count = attempt_count + 1,
        lease_expires_at = now() + (${BULK_CV_LEASE_MS}::int * interval '1 millisecond'),
        updated_at = now()
    WHERE id IN (
      SELECT id FROM public.bulk_cv_items
      WHERE ((status = 'queued' AND (lease_expires_at IS NULL OR lease_expires_at <= now()))
         OR (status = 'parsing' AND lease_expires_at < now()
             AND attempt_count < ${BULK_CV_ATTEMPT_CAP}))
      -- C1-F10: skip rows of non-active tenants (D3) + module off (D4).
      -- SRC-A4: a tenant batch needs bulk_cv_upload; a partner batch needs
      -- partner_portal + sourcing (the modules its upload route requires).
        ${tenantGateSql("bulk_cv_items")}
        AND (
          CASE WHEN EXISTS (
            SELECT 1 FROM public.bulk_cv_batches gate_b
             WHERE gate_b.tenant_id = bulk_cv_items.tenant_id
               AND gate_b.id = bulk_cv_items.batch_id
               AND gate_b.partner_org_id IS NOT NULL
          )
          THEN (${moduleNotDisabledSql("bulk_cv_items", "partner_portal")}
                AND ${moduleNotDisabledSql("bulk_cv_items", "sourcing")})
          ELSE ${moduleNotDisabledSql("bulk_cv_items", "bulk_cv_upload")}
          END
        )
      ORDER BY created_at
      LIMIT ${batchSize}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, tenant_id, batch_id, requisition_id, storage_key, file_name, attempt_count
  `;

  const result: BulkCvDrainResult = {
    claimed: rows.length,
    created: 0,
    duplicate: 0,
    failed: 0,
    retried: 0,
    retired,
  };
  if (rows.length === 0) return result;

  await Promise.all(
    rows.map(async (row) => {
      const child = log.child({
        bulk_cv_item_id: row.id,
        batch_id: row.batch_id,
        tenant_id: row.tenant_id,
        attempt: row.attempt_count,
        worker_id: workerId,
      });
      try {
        const outcome = await processItem(row, child, opts.parser);
        result[outcome] += 1;
      } catch (err) {
        const terminal =
          (err instanceof ItemError && err.terminal) || row.attempt_count >= BULK_CV_ATTEMPT_CAP;
        const reason =
          err instanceof ItemError
            ? err.reason
            : `error: ${(err instanceof Error ? err.message : String(err)).slice(0, 500)}`;
        if (terminal) {
          await poolSql`
            UPDATE public.bulk_cv_items
            SET status = 'failed', failure_reason = ${reason}, lease_expires_at = NULL,
                updated_at = now()
            WHERE id = ${row.id}
          `;
          result.failed += 1;
          child.warn({ reason }, "bulk_cv.failed");
        } else {
          const backoffMs = RETRY_BACKOFF_BASE_MS * 2 ** Math.max(0, row.attempt_count - 1);
          await poolSql`
            UPDATE public.bulk_cv_items
            SET status = 'queued', failure_reason = ${reason},
                lease_expires_at = now() + (${backoffMs}::int * interval '1 millisecond'),
                updated_at = now()
            WHERE id = ${row.id}
          `;
          result.retried += 1;
          child.warn({ reason, backoff_ms: backoffMs }, "bulk_cv.retry");
        }
      }
    }),
  );
  return result;
}

async function retireExhaustedLeases(log: Logger): Promise<number> {
  const rows = await poolSql<{ id: string }[]>`
    UPDATE public.bulk_cv_items
    SET status = 'failed',
        failure_reason = COALESCE(failure_reason || ' ', '') || '[lease expired at attempt cap]',
        lease_expires_at = NULL,
        updated_at = now()
    WHERE status = 'parsing'
      AND lease_expires_at < now()
      AND attempt_count >= ${BULK_CV_ATTEMPT_CAP}
    RETURNING id
  `;
  if (rows.length > 0) log.warn({ retired: rows.length }, "bulk_cv.leases_retired");
  return rows.length;
}

/** location_country is char(2): keep only an ISO-2 code the parser happened to return. */
function iso2OrNull(raw: string | null): string | null {
  if (!raw) return null;
  const t = raw.trim();
  return /^[A-Za-z]{2}$/.test(t) ? t.toUpperCase() : null;
}

function trimOrNull(raw: string | null | undefined, max: number): string | null {
  const t = raw?.trim();
  return t ? t.slice(0, max) : null;
}

async function processItem(
  row: ClaimedItem,
  log: Logger,
  parser: ResumeParser | undefined,
): Promise<Outcome> {
  if (!row.storage_key) throw new ItemError("file_missing", true);

  // ── 1. The requisition still accepts candidates ──────────────────────
  const [req] = await poolSql<{ status: string }[]>`
    SELECT status FROM public.requisitions
    WHERE tenant_id = ${row.tenant_id} AND id = ${row.requisition_id}
  `;
  if (!req || !(await loadTenantAcceptingStatuses(row.tenant_id)).has(req.status)) {
    throw new ItemError("requisition_not_accepting", true);
  }

  const [batch] = await poolSql<BatchInfo[]>`
    SELECT b.uploaded_by_user_id::text AS uploaded_by_user_id,
           b.uploaded_by_membership_id::text AS uploaded_by_membership_id,
           t.slug AS tenant_slug,
           b.source_detail,
           b.attestation_version,
           b.partner_org_id::text AS partner_org_id,
           b.submitted_by_partner_user_id::text AS submitted_by_partner_user_id,
           pu.active AS partner_active,
           pu.role::text AS partner_role,
           pu.full_name AS partner_full_name,
           pu.email AS partner_email
    FROM public.bulk_cv_batches b
    JOIN public.tenants t ON t.id = b.tenant_id
    LEFT JOIN public.partner_users pu
      ON pu.tenant_id = b.tenant_id AND pu.id = b.submitted_by_partner_user_id
     AND pu.partner_org_id = b.partner_org_id
    WHERE b.tenant_id = ${row.tenant_id} AND b.id = ${row.batch_id}
  `;
  // Unreachable by construction (FK, CASCADE).
  if (!batch) throw new ItemError("batch_missing", true);
  // SRC-A4 — a partner whose access was removed after uploading submits
  // nothing more (partnerProcedure would refuse them now too).
  const isPartnerBatch = batch.partner_org_id !== null;
  if (isPartnerBatch && batch.partner_active !== true) {
    throw new ItemError("partner_access_revoked", true);
  }
  if (isPartnerBatch) {
    // Cheap pre-check before the parse (a model call); the decision re-checks
    // inside its transaction, which is the authoritative one.
    const [assigned] = await poolSql<{ ok: number }[]>`
      SELECT 1 AS ok FROM public.partner_assignments
      WHERE tenant_id = ${row.tenant_id} AND partner_org_id = ${batch.partner_org_id}
        AND requisition_id = ${row.requisition_id} AND status = 'active'
      LIMIT 1
    `;
    if (!assigned) throw new ItemError("requisition_not_assigned", true);
  }

  // ── 2. Parse (outside any tx — a model call) ─────────────────────────
  let parse: Awaited<ReturnType<typeof parseStoredResume>>;
  try {
    parse = await parseStoredResume(row.storage_key, {
      tenantId: row.tenant_id,
      log,
      requestId: row.id,
      actorMembershipId: batch.uploaded_by_membership_id,
      logLabel: "bulkCv",
      rethrowStorageErrors: true,
      parser,
    });
  } catch (err) {
    if (err instanceof StorageNotFoundError) throw new ItemError("file_missing", true);
    throw err;
  }
  // parse_failed covers BOTH an unreadable file (no extractable text — no
  // model call, so a retry is free) and a parser/model failure (often
  // transient: rate limit, overload). Retried with backoff; after the cap the
  // item fails as unreadable_cv and the recruiter can Retry it.
  if (parse.parseStatus === "parse_failed" || !parse.parsed) {
    throw new ItemError("unreadable_cv", false);
  }
  const personal = parse.parsed.personal;
  const email = trimOrNull(personal.email, 320);
  const phone = trimOrNull(personal.phone, 64);
  const emailNorm = email ? normaliseEmail(email) : null;
  // Plausibility on the digits; the stored form (E.164, BUG-5) needs the
  // tenant's default country, so it is resolved inside the tenant-bound tx.
  const phoneUsable = phone !== null && normalisePhone(phone).length >= 6;
  if (!emailNorm && !phoneUsable) throw new ItemError("no_contact_details", true);

  if (isPartnerBatch) {
    return processPartnerItem(row, batch, parse, { email, phone: phoneUsable ? phone : null }, log);
  }

  // ── 3. One tenant-bound tx as the uploader ───────────────────────────
  const claims = {
    sub: batch.uploaded_by_user_id,
    tid: row.tenant_id,
    tenant_slug: batch.tenant_slug,
    roles: ["recruiter"],
  };
  return withTenantContext(
    claims,
    async ({ db }) => {
      const phoneNorm =
        phone && phoneUsable
          ? normalisePhone(
              phone,
              await resolvePhoneCountry(db, row.tenant_id, iso2OrNull(personal.location_country)),
            )
          : null;

      // Serialise concurrent items for the same identity (same email or
      // phone in two files of one batch). Sorted so two locks cannot deadlock.
      const lockKeys = [emailNorm ? `e:${emailNorm}` : null, phoneNorm ? `p:${phoneNorm}` : null]
        .filter((k): k is string => k !== null)
        .sort();
      for (const k of lockKeys) {
        await db.execute(
          drizzleSql`SELECT pg_advisory_xact_lock(hashtextextended(${`bulkcv:${row.tenant_id}:${k}`}, 0))`,
        );
      }

      const existingPerson = await findPersonByContact(db, row.tenant_id, {
        emailNormalised: emailNorm,
        phoneNormalised: phoneNorm,
      });

      const submissionMetadata = {
        source: "bulk_cv_upload",
        requisitionId: row.requisition_id,
        batchId: row.batch_id,
        itemId: row.id,
        fileName: row.file_name,
      };

      if (existingPerson) {
        const onReq = await findApplicationForPersonOnRequisition(
          db,
          row.tenant_id,
          existingPerson.id,
          row.requisition_id,
        );
        if (onReq) {
          await db.insert(candidateDedupAttempts).values({
            tenantId: row.tenant_id,
            attemptedByMembershipId: batch.uploaded_by_membership_id,
            submittedEmail: email,
            submittedPhone: phone,
            matchedPersonId: existingPerson.id,
            decision: "link_existing",
            decisionReason: "already_on_requisition",
            submissionMetadata,
          });
          await finishItem(db, row, "duplicate", "already_on_requisition", onReq);
          log.info({ outcome: "duplicate" }, "bulk_cv.done");
          return "duplicate";
        }
      }

      let personId: string;
      if (existingPerson) {
        personId = existingPerson.id;
        const linkedin = trimOrNull(personal.linkedin_url, 500);
        if (!existingPerson.linkedinUrl && linkedin) {
          await db
            .update(persons)
            .set({ linkedinUrl: linkedin, updatedAt: new Date() })
            .where(and(eq(persons.tenantId, row.tenant_id), eq(persons.id, personId)));
        }
      } else {
        const [inserted] = await db
          .insert(persons)
          .values({
            tenantId: row.tenant_id,
            fullName: trimOrNull(personal.full_name, 300),
            emailPrimary: email,
            emailNormalised: emailNorm,
            phonePrimary: phone,
            phoneNormalised: phoneNorm,
            locationCountry: iso2OrNull(personal.location_country),
            locationCity: trimOrNull(personal.location_city, 200),
            linkedinUrl: trimOrNull(personal.linkedin_url, 500),
          })
          .returning({ id: persons.id });
        if (!inserted) throw new Error("person insert returned no row");
        personId = inserted.id;
      }

      const ingest = await ingestApplication(db, {
        tenantId: row.tenant_id,
        requisitionId: row.requisition_id,
        personId,
        resumeUploadKey: row.storage_key as string,
        source: "bulk_upload",
        // SRC-A3 — the batch's "found on" board, if the recruiter set one.
        sourceDetail: isSourcingFoundOn(batch.source_detail) ? batch.source_detail : null,
        parse,
        // No candidate consent exists — see the header and migration 0123.
        candidateConsent: { grantedAt: null, version: null },
        log,
        requestId: row.id,
        logLabel: "bulkCv",
      });

      await db.insert(candidateDedupAttempts).values({
        tenantId: row.tenant_id,
        attemptedByMembershipId: batch.uploaded_by_membership_id,
        submittedEmail: email,
        submittedPhone: phone,
        matchedPersonId: existingPerson ? personId : null,
        decision: existingPerson ? "link_existing" : "allow_new",
        decisionReason: existingPerson ? "existing_person_new_requisition" : "no_match",
        submissionMetadata,
      });

      await finishItem(
        db,
        row,
        "created",
        ingest.wasNewCandidate ? "new_candidate" : "existing_candidate",
        { candidateId: ingest.candidateId, applicationId: ingest.applicationId },
      );
      log.info({ outcome: "created", new_candidate: ingest.wasNewCandidate }, "bulk_cv.done");
      return "created";
    },
    {
      actorUserId: batch.uploaded_by_user_id,
      actorMembershipId: batch.uploaded_by_membership_id,
      requestId: row.id,
      source: "system",
    },
  );
}

async function finishItem(
  db: TenantBoundDb,
  row: ClaimedItem,
  status: Outcome,
  detail: string,
  /** Null when nothing of the submitter's was linked (a blocked partner file). */
  link: { candidateId: string; applicationId: string } | null,
): Promise<void> {
  await db.execute(drizzleSql`
    UPDATE public.bulk_cv_items
    SET status = ${status}, outcome_detail = ${detail}, failure_reason = NULL,
        candidate_id = ${link?.candidateId ?? null}, application_id = ${link?.applicationId ?? null},
        lease_expires_at = NULL, updated_at = now()
    WHERE tenant_id = ${row.tenant_id} AND id = ${row.id}
  `);
}

/**
 * SRC-A4 — one file of a PARTNER batch through the single-submission
 * decision. Runs as the submitting partner user (synthetic partner claims,
 * the partnerProcedure shape; no tenant membership, no recruiter role). A
 * refusal rolls the transaction back and becomes a terminal ItemError with a
 * partner-readable reason; any other error takes the normal retry path.
 */
async function processPartnerItem(
  row: ClaimedItem,
  batch: BatchInfo,
  parse: Awaited<ReturnType<typeof parseStoredResume>>,
  contact: { email: string | null; phone: string | null },
  log: Logger,
): Promise<Outcome> {
  const personal = parse.parsed?.personal;
  const partnerOrgId = batch.partner_org_id as string;
  const partnerUserId = batch.submitted_by_partner_user_id as string;
  const fullName = trimOrNull(personal?.full_name, 300);
  const foundOn = isSourcingFoundOn(batch.source_detail) ? batch.source_detail : null;
  const claims = {
    sub: batch.uploaded_by_user_id,
    tid: row.tenant_id,
    tenant_slug: batch.tenant_slug,
    // Non-null: processItem refused the item unless the partner user row was
    // found and active.
    roles: [batch.partner_role as string],
  };
  try {
    return await withTenantContext(
      claims,
      async ({ db }) => {
        const outcome = await decidePartnerSubmission(db, {
          tenantId: row.tenant_id,
          partnerOrgId,
          partnerUserId,
          requisitionId: row.requisition_id,
          resumeUploadKey: row.storage_key as string,
          consentVersion: batch.attestation_version,
          candidate: {
            fullName,
            email: contact.email,
            phone: contact.phone,
            locationCountry: iso2OrNull(personal?.location_country ?? null),
            locationCity: trimOrNull(personal?.location_city, 200),
            linkedinUrl: trimOrNull(personal?.linkedin_url, 500),
          },
          submissionMetadata: {
            source: "partner_bulk_upload",
            requisitionId: row.requisition_id,
            batchId: row.batch_id,
            itemId: row.id,
            fileName: row.file_name,
            consentVersion: batch.attestation_version,
            foundOn,
          },
          foundOn,
          parse,
          serialiseByContact: true,
          onReceipt: (applicationId) =>
            enqueuePartnerSubmissionReceived(
              db,
              { log, requestId: row.id },
              {
                tenantId: row.tenant_id,
                requisitionId: row.requisition_id,
                applicationId,
                candidateName: fullName ?? row.file_name,
                partnerContactName: batch.partner_full_name ?? "",
                partnerEmail: batch.partner_email ?? "",
              },
            ),
          log,
          requestId: row.id,
          logLabel: "partnerBulkCv",
        });
        const item = partnerBulkItemFromOutcome(outcome);
        await finishItem(
          db,
          row,
          item.status,
          item.outcomeDetail,
          outcome.outcome === "duplicate_blocked"
            ? null
            : { candidateId: outcome.candidateId, applicationId: outcome.applicationId },
        );
        log.info({ outcome: outcome.outcome, detail: item.outcomeDetail }, "bulk_cv.partner_done");
        return item.status;
      },
      {
        actorUserId: batch.uploaded_by_user_id,
        actorMembershipId: null,
        requestId: row.id,
        source: "system",
      },
    );
  } catch (err) {
    if (err instanceof PartnerSubmissionRefusal) {
      throw new ItemError(
        partnerBulkRefusalReason(
          err.reason,
          err.coolingEndsAt ? err.coolingEndsAt.toISOString().slice(0, 10) : null,
        ),
        true,
      );
    }
    throw err;
  }
}
