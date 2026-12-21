import { z } from "zod";
import {
  bulkCvBatchCountsSchema,
  bulkCvItemStatusSchema,
  type BulkCvItemStatus,
} from "./bulk-cv-upload";
import { isSourcingFoundOn, type SourcingFoundOn } from "./sourcing-attribution";

/**
 * SRC-A4 — a partner submits several CVs at once for a requisition assigned
 * to their org (a Naukri Resdex / LinkedIn Recruiter export is many CVs).
 *
 * The files ride the PC-2 bulk CV pipeline (bulk_cv_batches / bulk_cv_items,
 * migration 0142 adds the partner columns): POST /api/upload/partner-bulk-cv
 * stores them, the bulk-CV drain reads each CV for contact details and runs
 * the SAME decision a single partner submission runs
 * (apps/api/src/lib/partner-submission.ts). This module holds the pure parts:
 * the batch limits, form-field validation, the mapping from a decision to the
 * stored item row, and the partner-facing wording of each stored row.
 *
 * Non-disclosure (requirements.md §6.4): a file blocked by another org's
 * claim says only how many days ago the candidate was submitted — exactly what
 * the single-submit "duplicate_blocked" outcome reveals. Never the org.
 */

const pgUuid = z.guid();

/** Most files one partner batch may hold (cumulative across requests). */
export const PARTNER_BULK_CV_MAX_FILES = 50;

/* ───────────────────────────── upload form fields ───────────────────────────── */

export type FoundOnFieldResult =
  | { ok: true; foundOn: SourcingFoundOn | null }
  | { ok: false; error: "invalid_found_on" };

/** Optional multipart `foundOn`: absent / blank = not from a search. */
export function parseFoundOnField(raw: string | null | undefined): FoundOnFieldResult {
  if (raw === null || raw === undefined || raw.trim() === "") return { ok: true, foundOn: null };
  return isSourcingFoundOn(raw)
    ? { ok: true, foundOn: raw }
    : { ok: false, error: "invalid_found_on" };
}

export type PartnerBulkAttestationResult =
  | { ok: true; consentVersion: string }
  | {
      ok: false;
      error: "consent_required" | "ownership_acknowledgement_required" | "invalid_consent_version";
    };

/**
 * The consent + ownership attestation a partner gives ONCE per batch — the
 * same three facts a single submission carries (`consentAttested`,
 * `ownershipAcknowledged` both literally true, `consentVersion` 1–40 chars:
 * partnerSubmitCandidateInputSchema's rules).
 */
export function parsePartnerBulkAttestation(fields: {
  consentAttested: string | null | undefined;
  ownershipAcknowledged: string | null | undefined;
  consentVersion: string | null | undefined;
}): PartnerBulkAttestationResult {
  if (fields.consentAttested !== "true") return { ok: false, error: "consent_required" };
  if (fields.ownershipAcknowledged !== "true") {
    return { ok: false, error: "ownership_acknowledgement_required" };
  }
  const v = fields.consentVersion ?? "";
  if (v.length < 1 || v.length > 40) return { ok: false, error: "invalid_consent_version" };
  return { ok: true, consentVersion: v };
}

/**
 * Files a request may add to a batch already holding `alreadyInBatch`
 * (skipped files excluded). Over the cap the whole request is refused.
 */
export function partnerBulkFitsCap(
  alreadyInBatch: number,
  inThisUpload: number,
  maxFiles: number = PARTNER_BULK_CV_MAX_FILES,
): boolean {
  return alreadyInBatch + inThisUpload <= maxFiles;
}

/* ───────────────────────────── decision → stored item ───────────────────────────── */

/** The subset of a single-submit outcome the item row needs. */
export type PartnerDecisionOutcomeView =
  | { outcome: "created" }
  | { outcome: "added_to_existing"; alreadyOnThisReq: boolean }
  | { outcome: "duplicate_blocked"; blockedDaysAgo: number };

/** Why a decision refused the submission (mirrors the single-submit errors). */
export type PartnerSubmissionRefusalReason =
  | "requisition_not_assigned"
  | "requisition_not_accepting"
  | "cooling_off"
  | "claimed_concurrently";

export interface PartnerBulkItemOutcome {
  status: Extract<BulkCvItemStatus, "created" | "duplicate">;
  outcomeDetail: string;
}

/** Stored bulk_cv_items status + outcome_detail for a decision outcome. */
export function partnerBulkItemFromOutcome(o: PartnerDecisionOutcomeView): PartnerBulkItemOutcome {
  switch (o.outcome) {
    case "created":
      return { status: "created", outcomeDetail: "partner_submitted" };
    case "added_to_existing":
      return o.alreadyOnThisReq
        ? { status: "duplicate", outcomeDetail: "already_submitted_by_you" }
        : { status: "created", outcomeDetail: "added_to_existing_claim" };
    case "duplicate_blocked":
      return {
        status: "duplicate",
        outcomeDetail: `duplicate_blocked:${Math.max(0, Math.floor(o.blockedDaysAgo))}`,
      };
  }
}

/** Stored bulk_cv_items failure_reason for a refusal. */
export function partnerBulkRefusalReason(
  reason: PartnerSubmissionRefusalReason,
  coolingEndsOn?: string | null,
): string {
  if (reason === "cooling_off") {
    return coolingEndsOn && /^\d{4}-\d{2}-\d{2}$/.test(coolingEndsOn)
      ? `cooling_off_until:${coolingEndsOn}`
      : "cooling_off";
  }
  return reason;
}

/* ───────────────────────────── stored item → partner wording ───────────────────────────── */

export const PARTNER_BULK_ITEM_RESULTS = [
  "pending",
  "submitted",
  "already_yours",
  "duplicate",
  "refused",
  "unreadable",
] as const;
export const partnerBulkItemResultSchema = z.enum(PARTNER_BULK_ITEM_RESULTS);
export type PartnerBulkItemResult = z.infer<typeof partnerBulkItemResultSchema>;

/** Files that never became a CV we could read (upload-time skips included). */
const UNREADABLE_MESSAGES: Record<string, string> = {
  unreadable_cv: "Could not read this CV (scanned image or unreadable text).",
  no_contact_details: "No email address or phone number found in the CV.",
  file_missing: "The stored file was not found. Submit it again.",
  storage_failed: "The upload failed. Submit it again.",
  too_large: "Larger than the per-file limit.",
  empty_file: "Empty file.",
  legacy_doc_not_supported: "Old .doc format. Save it as PDF or DOCX.",
  not_a_valid_file: "The file content does not match its type.",
  not_a_cv_type: "Not a PDF or DOCX.",
  unsafe_path: "Unsafe file name in the archive.",
  nested_archive: "An archive inside an archive.",
  encrypted: "Password-protected.",
  unsupported_compression: "Unsupported zip compression.",
  suspicious_compression: "Suspicious compression ratio.",
  corrupt_entry: "Damaged file in the archive.",
  corrupt_archive: "Damaged archive.",
  not_a_zip: "Not a valid zip.",
  archive_too_large: "The archive is larger than the batch limit.",
  too_many_entries: "The archive has too many files.",
  zip64_not_supported: "Archive format not supported (zip64).",
  batch_size_exceeded: "The batch size limit was reached.",
};

const REFUSED_MESSAGES: Record<string, string> = {
  requisition_not_accepting: "This role stopped accepting candidates before the CV was processed.",
  requisition_not_assigned:
    "This role is no longer assigned to your organisation, so the CV was not submitted.",
  claimed_concurrently:
    "Another submission of this candidate was being processed at the same moment, so this one was not submitted.",
  partner_access_revoked: "Your access was removed before this CV was processed.",
  cooling_off: "This candidate was recently declined and cannot be submitted again yet.",
};

export interface PartnerBulkItemView {
  result: PartnerBulkItemResult;
  /** One line, safe to show the partner. Never another org's name. */
  message: string;
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The partner-facing reading of one stored item. Unknown codes and raw
 * error text (failure_reason "error: …" from an unexpected exception) are
 * never shown: they become a generic line.
 */
export function toPartnerBulkItemView(row: {
  status: BulkCvItemStatus;
  outcomeDetail: string | null;
  failureReason: string | null;
}): PartnerBulkItemView {
  const detail = row.outcomeDetail ?? "";
  const reason = row.failureReason ?? "";
  switch (row.status) {
    case "queued":
      return { result: "pending", message: "Waiting to be read." };
    case "parsing":
      return { result: "pending", message: "Reading the CV…" };
    case "created":
      return detail === "added_to_existing_claim"
        ? {
            result: "already_yours",
            message:
              "You already own this candidate from another role; your existing ownership covers this role too, and they have been added to it.",
          }
        : { result: "submitted", message: "Submitted. The candidate is now in the pipeline." };
    case "duplicate": {
      if (detail === "already_submitted_by_you") {
        return {
          result: "already_yours",
          message: "You already submitted this candidate for this role.",
        };
      }
      if (detail === "same_file_in_batch") {
        return { result: "duplicate", message: "The same file was uploaded twice in this batch." };
      }
      const m = /^duplicate_blocked:(\d+)$/.exec(detail);
      if (m) {
        const days = Number(m[1]);
        return {
          result: "duplicate",
          message: `This candidate is already in our pipeline (submitted ${plural(days, "day", "days")} ago). Ownership belongs to the first valid submission, so you may not submit them for this role.`,
        };
      }
      return { result: "duplicate", message: "This candidate is already in our pipeline." };
    }
    case "failed": {
      const cooling = /^cooling_off_until:(\d{4}-\d{2}-\d{2})$/.exec(reason);
      if (cooling) {
        return {
          result: "refused",
          message: `This candidate was recently declined and can be submitted again from ${cooling[1]}.`,
        };
      }
      const refused = REFUSED_MESSAGES[reason];
      if (refused) return { result: "refused", message: refused };
      const unreadable = UNREADABLE_MESSAGES[reason];
      if (unreadable) return { result: "unreadable", message: unreadable };
      return { result: "unreadable", message: "This file could not be processed." };
    }
    case "skipped":
      return {
        result: "unreadable",
        message: UNREADABLE_MESSAGES[reason] ?? "This file could not be used.",
      };
  }
}

export type PartnerBulkResultCounts = Record<PartnerBulkItemResult, number> & { total: number };

export function emptyPartnerBulkResultCounts(): PartnerBulkResultCounts {
  return {
    total: 0,
    pending: 0,
    submitted: 0,
    already_yours: 0,
    duplicate: 0,
    refused: 0,
    unreadable: 0,
  };
}

export function countPartnerBulkResults(
  views: readonly Pick<PartnerBulkItemView, "result">[],
): PartnerBulkResultCounts {
  const out = emptyPartnerBulkResultCounts();
  for (const v of views) {
    out[v.result] += 1;
    out.total += 1;
  }
  return out;
}

/* ───────────────────────────── tRPC shapes ───────────────────────────── */

const count = z.number().int().nonnegative();

export const partnerBulkResultCountsSchema = z
  .object({
    total: count,
    pending: count,
    submitted: count,
    already_yours: count,
    duplicate: count,
    refused: count,
    unreadable: count,
  })
  .strict();

export const partnerBulkBatchSummarySchema = z
  .object({
    id: pgUuid,
    requisitionId: pgUuid,
    createdAt: z.string(),
    foundOn: z.string().nullable(),
    counts: partnerBulkResultCountsSchema,
    /** No file is waiting or being read. */
    done: z.boolean(),
  })
  .strict();
export type PartnerBulkBatchSummary = z.infer<typeof partnerBulkBatchSummarySchema>;

export const partnerBulkItemRowSchema = z
  .object({
    id: pgUuid,
    fileName: z.string(),
    status: bulkCvItemStatusSchema,
    result: partnerBulkItemResultSchema,
    message: z.string(),
    /** Only for files that became (or already were) this org's submission. */
    candidateName: z.string().nullable(),
    updatedAt: z.string(),
  })
  .strict();
export type PartnerBulkItemRow = z.infer<typeof partnerBulkItemRowSchema>;

export const partnerListBulkCvBatchesInputSchema = z.object({ requisitionId: pgUuid });
export type PartnerListBulkCvBatchesInput = z.infer<typeof partnerListBulkCvBatchesInputSchema>;
export const partnerListBulkCvBatchesOutputSchema = z
  .object({
    /** False when the tenant does not have the `sourcing` module. */
    available: z.boolean(),
    maxFilesPerBatch: z.number().int().positive(),
    maxFileBytes: z.number().int().positive(),
    batches: z.array(partnerBulkBatchSummarySchema),
  })
  .strict();
export type PartnerListBulkCvBatchesOutput = z.infer<typeof partnerListBulkCvBatchesOutputSchema>;

export const partnerGetBulkCvBatchInputSchema = z.object({ batchId: pgUuid });
export type PartnerGetBulkCvBatchInput = z.infer<typeof partnerGetBulkCvBatchInputSchema>;
export const partnerGetBulkCvBatchOutputSchema = z
  .object({
    batch: partnerBulkBatchSummarySchema,
    items: z.array(partnerBulkItemRowSchema),
  })
  .strict();
export type PartnerGetBulkCvBatchOutput = z.infer<typeof partnerGetBulkCvBatchOutputSchema>;

/** Response of POST /api/upload/partner-bulk-cv (raw bulk counts, like the tenant route). */
export const partnerBulkCvUploadResponseSchema = z.object({
  batchId: pgUuid,
  accepted: count,
  skipped: z.array(z.object({ fileName: z.string(), reason: z.string() })),
  counts: bulkCvBatchCountsSchema,
});
export type PartnerBulkCvUploadResponse = z.infer<typeof partnerBulkCvUploadResponseSchema>;
