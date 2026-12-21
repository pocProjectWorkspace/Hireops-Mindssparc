/**
 * The per-candidate decision of a PARTNER submission (PARTNER-02), shared by
 * the single submit (tRPC partnerSubmitCandidate) and the partner bulk
 * submit (SRC-A4, the bulk-CV drain in apps/workers).
 *
 * Moved verbatim out of partnerSubmitCandidate (router.ts): same checks in
 * the same order, same rows written, same receipt. What stays in the
 * procedure is the tRPC wiring — input validation, `withAudit`, building the
 * submission metadata, and turning a {@link PartnerSubmissionRefusal} into
 * the TRPCError it always threw. The drain maps the same refusals to a
 * per-file reason instead.
 *
 * The wireflows' dedup decision tree (§3.5), all on the CALLER's tenant-bound
 * transaction so it commits or rolls back atomically:
 *
 *   (a) no covering active claim → create candidate + application + ownership
 *       claim (window + scope from the org's MSA, else the tenant default;
 *       BUG-12) + dedup-attempt(accepted). The candidate enters the SAME
 *       recruiter pipeline as a direct applicant (parse/knockout/score).
 *   (b) active claim owned by ANOTHER partner → reject; record a
 *       dedup-attempt(block_active_claim). The outcome reveals only how many
 *       days ago it was claimed — never the owner (requirements.md §6.4).
 *   (c) active claim owned by THIS partner (another req) → add a second
 *       application for this req under the existing claim; no new claim.
 *
 * Race guard: the partial-unique index one_active_claim_per_person on
 * (tenant_id, person_id) WHERE status='active' is the DB-level guarantee that
 * two partners racing the SAME resolved person can't both create a claim —
 * the loser's INSERT violates the constraint, aborting its tx
 * (→ refusal `claimed_concurrently`).
 *
 * Refusals are THROWN (never returned): every one of them must roll the
 * caller's transaction back, exactly as the TRPCError they replace did.
 */

import { TRPCError } from "@trpc/server";
import { and, eq, sql as dsql } from "drizzle-orm";
import {
  applications,
  candidateDedupAttempts,
  candidateOwnershipClaims,
  partnerAssignments,
  persons,
  positions,
  requisitions,
  tenants,
  type TenantBoundDb,
} from "@hireops/db";
import type { Logger } from "@hireops/observability";
import {
  resolvePartnerDefaults,
  type PartnerSubmitCandidateOutput,
  type PartnerSubmissionRefusalReason,
  type ScreeningAnswersInput,
  type SourcingFoundOn,
} from "@hireops/api-types";
import {
  findPersonByContact,
  findReapplyCoolingOff,
  ingestApplication,
  normaliseEmail,
  normalisePhone,
  parseStoredResume,
  resolvePhoneCountry,
  type StoredResumeParse,
} from "./application-ingest";
import { loadAcceptingStatuses, loadScreeningPolicy } from "./policy-parameters";
import { newClaimScope, resolveClaimForSubmission } from "./partner-claims";
import { getLivePartnerMsa } from "./partner-commercials";
import {
  enqueuePartnerEmail,
  formatPartnerEmailDate,
  type PartnerEmailDb,
  type PartnerEmailLogContext,
} from "./partner-stage-email";

/** router.ts's firstOrThrow, copied so the error is the one single submit always threw. */
function firstOrThrow<T>(rows: T[], label: string): T {
  const row = rows[0];
  if (!row) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: `expected at least one row from ${label}`,
    });
  }
  return row;
}

/** A refusal of the submission. The caller's transaction must roll back. */
export class PartnerSubmissionRefusal extends Error {
  constructor(
    public readonly reason: PartnerSubmissionRefusalReason,
    /** requisition_not_accepting — the requisition's status. */
    public readonly reqStatus: string | null = null,
    /** cooling_off — when the cooling-off period ends. */
    public readonly coolingEndsAt: Date | null = null,
  ) {
    super(reason);
    this.name = "PartnerSubmissionRefusal";
  }
}

/**
 * The candidate as submitted. Single submit always has a name, an email and a
 * phone (input schema); a bulk file has whatever the CV parser found (at
 * least one of email / phone — the drain refuses a CV with neither).
 */
export interface PartnerSubmissionCandidate {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  locationCountry?: string | null;
  /** Bulk only (the parser's city); single submit never sets it. */
  locationCity?: string | null;
  linkedinUrl?: string | null;
}

export interface DecidePartnerSubmissionArgs {
  tenantId: string;
  partnerOrgId: string;
  partnerUserId: string;
  requisitionId: string;
  resumeUploadKey: string;
  consentVersion: string;
  candidate: PartnerSubmissionCandidate;
  /** candidate_dedup_attempts.submission_metadata + applications.partner_submission_metadata. */
  submissionMetadata: Record<string, unknown>;
  /** PC-7 — screening answers the partner supplied (stored with source 'partner'). */
  screening?: ScreeningAnswersInput;
  /** SRC-A3 — the board the partner found the CV on (applications.source_detail). */
  foundOn?: SourcingFoundOn | null;
  /**
   * The CV already parsed by the caller (the drain parses first, to find the
   * contact details). Omitted → parsed here, as single submit always has.
   */
  parse?: StoredResumeParse;
  /**
   * Bulk only: advisory-lock the normalised email / phone before the person
   * lookup so two files for the same new person (one batch, drained
   * concurrently) cannot both create a person. Uses the tenant bulk-CV
   * drain's lock keys, so the two drains serialise on the same identity too.
   * Single submit leaves this off (unchanged behaviour).
   */
  serialiseByContact?: boolean;
  /**
   * P0.4 — enqueue the receipt to the submitting partner user, called on
   * `created` and `added_to_existing` (never on `duplicate_blocked`) inside
   * the same transaction, at the point single submit always enqueued it.
   */
  onReceipt: (applicationId: string) => Promise<void>;
  log: Logger;
  requestId: string;
  /** Log label for the parse + ingest (default "partnerSubmit"). */
  logLabel?: string;
}

/**
 * Materialise a partner-sourced candidate into the recruitment pipeline:
 * parse the CV (unless the caller already did), then hand off to the shared
 * ingest core (lib/application-ingest.ts — knockouts, candidate upsert,
 * application upsert, scoring enqueue), the same core the PC-2 bulk-CV drain
 * runs, so a partner-sourced candidate is indistinguishable from a direct
 * applicant to the recruiter. Runs on the caller's tenant-bound tx so it
 * commits/rolls back atomically with the ownership-claim decision.
 *
 * Attribution: application.source = 'partner_empanelled', plus the
 * source_partner_id / submitted_by_partner_user_id / partner_submission_metadata
 * columns the schema pre-wired for exactly this. The candidate row (when new)
 * carries the partner's consent attestation.
 */
export async function ingestPartnerApplication(
  db: TenantBoundDb,
  args: {
    tenantId: string;
    requisitionId: string;
    personId: string;
    resumeUploadKey: string;
    consentVersion: string;
    partnerOrgId: string;
    partnerUserId: string;
    partnerSubmissionMetadata: Record<string, unknown>;
    screening?: ScreeningAnswersInput;
    foundOn?: SourcingFoundOn | null;
    parse?: StoredResumeParse;
    log: Logger;
    requestId: string;
    logLabel?: string;
  },
): Promise<{
  candidateId: string;
  applicationId: string;
  wasNewApplication: boolean;
  parseStatus: "received" | "parse_failed";
}> {
  const logLabel = args.logLabel ?? "partnerSubmit";
  const parse =
    args.parse ??
    (await parseStoredResume(args.resumeUploadKey, {
      tenantId: args.tenantId,
      log: args.log,
      requestId: args.requestId,
      logLabel,
    }));
  const ingest = await ingestApplication(db, {
    tenantId: args.tenantId,
    requisitionId: args.requisitionId,
    personId: args.personId,
    resumeUploadKey: args.resumeUploadKey,
    source: "partner_empanelled",
    sourceDetail: args.foundOn ?? null,
    parse,
    candidateConsent: { grantedAt: new Date(), version: args.consentVersion },
    screening: { supplied: args.screening, source: "partner" },
    partner: {
      partnerOrgId: args.partnerOrgId,
      partnerUserId: args.partnerUserId,
      submissionMetadata: args.partnerSubmissionMetadata,
    },
    log: args.log,
    requestId: args.requestId,
    logLabel,
  });
  return {
    candidateId: ingest.candidateId,
    applicationId: ingest.applicationId,
    wasNewApplication: ingest.wasNewApplication,
    parseStatus: ingest.parseStatus,
  };
}

/**
 * Run the decision for one candidate. Returns the outcome; throws
 * {@link PartnerSubmissionRefusal} for every refusal (and lets any other error
 * propagate unchanged).
 */
export async function decidePartnerSubmission(
  db: TenantBoundDb,
  args: DecidePartnerSubmissionArgs,
): Promise<PartnerSubmitCandidateOutput> {
  const { tenantId, partnerOrgId, partnerUserId, requisitionId, candidate } = args;
  const submissionMetadata = args.submissionMetadata;

  // 1. Authorization: the req MUST be actively assigned to this org.
  //    Assignment IS the authorization — no assignment, no submission.
  const [assignment] = await db
    .select({ reqStatus: requisitions.status })
    .from(partnerAssignments)
    .innerJoin(
      requisitions,
      and(
        eq(requisitions.tenantId, partnerAssignments.tenantId),
        eq(requisitions.id, partnerAssignments.requisitionId),
      ),
    )
    .where(
      and(
        eq(partnerAssignments.tenantId, tenantId),
        eq(partnerAssignments.partnerOrgId, partnerOrgId),
        eq(partnerAssignments.requisitionId, requisitionId),
        eq(partnerAssignments.status, "active"),
      ),
    )
    .limit(1);
  if (!assignment) {
    throw new PartnerSubmissionRefusal("requisition_not_assigned");
  }
  if (!(await loadAcceptingStatuses(tenantId)).has(assignment.reqStatus)) {
    throw new PartnerSubmissionRefusal("requisition_not_accepting", assignment.reqStatus);
  }

  const emailNorm = candidate.email ? normaliseEmail(candidate.email) : null;
  // BUG-5: E.164 using the candidate's country, else the tenant's
  // defaultCountry setting (findPersonByContact matches legacy forms).
  const phoneNorm = candidate.phone
    ? normalisePhone(
        candidate.phone,
        await resolvePhoneCountry(db, tenantId, candidate.locationCountry),
      )
    : null;

  if (args.serialiseByContact) {
    // Sorted so two locks cannot deadlock (the tenant bulk-CV drain's keys).
    const lockKeys = [emailNorm ? `e:${emailNorm}` : null, phoneNorm ? `p:${phoneNorm}` : null]
      .filter((k): k is string => k !== null)
      .sort();
    for (const k of lockKeys) {
      await db.execute(
        dsql`SELECT pg_advisory_xact_lock(hashtextextended(${`bulkcv:${tenantId}:${k}`}, 0))`,
      );
    }
  }

  // 2. Resolve an EXISTING person by exact normalised email (the
  //    Wave-1 dedup pivot per partner-data-model.md), falling back to
  //    phone so we reuse a person a direct applicant already created.
  //    No fuzzy matching. Lookup only — creation is deferred to the
  //    "created" branch so a blocked submission creates nothing.
  //    Shared with the PC-2 bulk-CV drain (lib/application-ingest.ts).
  const existingPerson = await findPersonByContact(db, tenantId, {
    emailNormalised: emailNorm,
    phoneNormalised: phoneNorm,
  });

  // 3. If the person already exists, inspect their active claims.
  //    BUG-12: a claim's exclusivity is org_wide (covers every req)
  //    or req_only (covers only the req it was made on), snapshotted
  //    from the owning org's MSA at claim time. A person may hold
  //    several req_only claims (different reqs, different orgs) but
  //    at most one org_wide claim (partial unique, 0132). The person
  //    lock serialises concurrent submissions of the same person, so
  //    the read-decide-insert below cannot interleave.
  // C2-F7 / PP8 — a person the tenant rejected within its re-apply
  // cooling-off period cannot be re-submitted until it ends.
  if (existingPerson) {
    const coolingEndsAt = await findReapplyCoolingOff(
      db,
      tenantId,
      existingPerson.id,
      (await loadScreeningPolicy(tenantId)).reapplyCoolingOffDays,
    );
    if (coolingEndsAt) {
      throw new PartnerSubmissionRefusal("cooling_off", null, coolingEndsAt);
    }
  }
  let personHasActiveClaims = false;
  if (existingPerson) {
    await db.execute(
      dsql`SELECT pg_advisory_xact_lock(hashtextextended(${`partner_claim:${tenantId}:${existingPerson.id}`}, 0))`,
    );
    const activeClaims = await db
      .select({
        id: candidateOwnershipClaims.id,
        partnerOrgId: candidateOwnershipClaims.partnerOrgId,
        claimedAt: candidateOwnershipClaims.claimedAt,
        claimedViaApplicationId: candidateOwnershipClaims.claimedViaApplicationId,
        exclusivityScope: candidateOwnershipClaims.exclusivityScope,
        requisitionId: candidateOwnershipClaims.requisitionId,
      })
      .from(candidateOwnershipClaims)
      .where(
        and(
          eq(candidateOwnershipClaims.tenantId, tenantId),
          eq(candidateOwnershipClaims.personId, existingPerson.id),
          eq(candidateOwnershipClaims.status, "active"),
        ),
      )
      .orderBy(candidateOwnershipClaims.claimedAt);
    personHasActiveClaims = activeClaims.length > 0;
    const decision = resolveClaimForSubmission(activeClaims, partnerOrgId, requisitionId);

    if (decision.kind === "blocked") {
      const claim = decision.claim;
      // (b) owned by ANOTHER partner → reject. Record the block; do
      // NOT create person/candidate/application/claim.
      await db.insert(candidateDedupAttempts).values({
        tenantId,
        attemptedByPartnerUserId: partnerUserId,
        submittedEmail: candidate.email,
        submittedPhone: candidate.phone,
        matchedPersonId: existingPerson.id,
        decision: "block_active_claim",
        decisionReason: "owned_by_other_partner",
        submissionMetadata,
      });
      const blockedDaysAgo = Math.max(
        0,
        Math.floor((Date.now() - claim.claimedAt.getTime()) / 86_400_000),
      );
      return { outcome: "duplicate_blocked", blockedDaysAgo };
    }

    if (decision.kind === "own") {
      const claim = decision.claim;
      // (c) owned by THIS partner → add a second application for this
      // req under the existing claim (no new claim — the partial
      // unique already holds one active claim for this person).
      const ingest = await ingestPartnerApplication(db, {
        tenantId,
        requisitionId,
        personId: existingPerson.id,
        resumeUploadKey: args.resumeUploadKey,
        consentVersion: args.consentVersion,
        partnerOrgId,
        partnerUserId,
        partnerSubmissionMetadata: submissionMetadata,
        screening: args.screening,
        foundOn: args.foundOn,
        parse: args.parse,
        log: args.log,
        requestId: args.requestId,
        logLabel: args.logLabel,
      });
      await db.insert(candidateDedupAttempts).values({
        tenantId,
        attemptedByPartnerUserId: partnerUserId,
        submittedEmail: candidate.email,
        submittedPhone: candidate.phone,
        matchedPersonId: existingPerson.id,
        decision: "link_existing",
        decisionReason: ingest.wasNewApplication
          ? "added_to_existing_claim"
          : "already_on_this_req",
        submissionMetadata,
      });
      // The req the original claim was made against, for the copy.
      let priorRequisitionTitle: string | null = null;
      if (claim.claimedViaApplicationId) {
        const [prior] = await db
          .select({ title: positions.title })
          .from(applications)
          .innerJoin(
            requisitions,
            and(
              eq(requisitions.tenantId, applications.tenantId),
              eq(requisitions.id, applications.requisitionId),
            ),
          )
          .innerJoin(
            positions,
            and(
              eq(positions.tenantId, requisitions.tenantId),
              eq(positions.id, requisitions.positionId),
            ),
          )
          .where(
            and(
              eq(applications.tenantId, tenantId),
              eq(applications.id, claim.claimedViaApplicationId),
            ),
          )
          .limit(1);
        priorRequisitionTitle = prior?.title ?? null;
      }
      // P0.4 — receipt to the submitting partner user. Dedup is per
      // application, so a repeat submission against the SAME req
      // (alreadyOnThisReq) reuses the existing key and sends nothing.
      await args.onReceipt(ingest.applicationId);
      return {
        outcome: "added_to_existing",
        applicationId: ingest.applicationId,
        candidateId: ingest.candidateId,
        claimId: claim.id,
        alreadyOnThisReq: !ingest.wasNewApplication,
        priorRequisitionTitle,
        priorClaimedAt: claim.claimedAt.toISOString(),
        parseStatus: ingest.parseStatus,
      };
    }
    // Person exists but NO active claim covers this req (none at
    // all — expired/released — or only other orgs' req_only claims on
    // other reqs) → falls through to "created" for a fresh claim.
  }

  // 4. (a) create. Resolve or create the person first.
  let personId: string;
  let dedupDecision: "allow_new" | "link_existing";
  let dedupReason: string;
  if (existingPerson) {
    personId = existingPerson.id;
    dedupDecision = "link_existing";
    dedupReason = personHasActiveClaims
      ? "claimed_outside_req_only_claims"
      : "reclaimed_no_active_claim";
    if (!existingPerson.linkedinUrl && candidate.linkedinUrl) {
      await db
        .update(persons)
        .set({ linkedinUrl: candidate.linkedinUrl, updatedAt: new Date() })
        .where(and(eq(persons.tenantId, tenantId), eq(persons.id, personId)));
    }
  } else {
    personId = await db
      .insert(persons)
      .values({
        tenantId,
        fullName: candidate.fullName,
        emailPrimary: candidate.email,
        emailNormalised: emailNorm,
        phonePrimary: candidate.phone,
        phoneNormalised: phoneNorm,
        locationCountry: candidate.locationCountry ?? null,
        ...(candidate.locationCity ? { locationCity: candidate.locationCity } : {}),
        linkedinUrl: candidate.linkedinUrl ?? null,
      })
      .returning({ id: persons.id })
      .then((rows) => firstOrThrow(rows, "partner person insert").id);
    dedupDecision = "allow_new";
    dedupReason = "no_match";
  }

  const ingest = await ingestPartnerApplication(db, {
    tenantId,
    requisitionId,
    personId,
    resumeUploadKey: args.resumeUploadKey,
    consentVersion: args.consentVersion,
    partnerOrgId,
    partnerUserId,
    partnerSubmissionMetadata: submissionMetadata,
    screening: args.screening,
    foundOn: args.foundOn,
    parse: args.parse,
    log: args.log,
    requestId: args.requestId,
    logLabel: args.logLabel,
  });

  // The ownership claim — the exclusivity window runs from now. Two
  // layers, agreement first: P2.2 made the per-org window real, so an
  // org WITH agreed terms gets its live partner_msa's
  // exclusivity_window_days; A3 made the other layer configurable, so
  // an org WITHOUT an MSA gets the tenant's
  // settings.partnerDefaults.claimWindowDays (schema default 90 — the
  // same 90 the partner_msa column defaults to, so an un-contracted
  // partner and a default MSA still behave identically, and an
  // unconfigured tenant is byte-identical to the hard-coded constant
  // this replaced). Both reads happen INSIDE this tx, so terms — or a
  // tenant default — changed a second ago apply to this submission.
  const liveMsa = await getLivePartnerMsa(db, tenantId, partnerOrgId);
  const [tenantSettingsRow] = await db
    .select({ settings: tenants.settings })
    .from(tenants)
    .where(eq(tenants.id, tenantId))
    .limit(1);
  const partnerDefaults = resolvePartnerDefaults(
    ((tenantSettingsRow?.settings ?? {}) as Record<string, unknown>).partnerDefaults,
  );
  const claimWindowDays = liveMsa?.exclusivityWindowDays ?? partnerDefaults.claimWindowDays;
  // BUG-12 — snapshot the MSA's exclusivity scope onto the claim.
  const claimScope = newClaimScope(liveMsa?.exclusivityScope, requisitionId);
  const claimedAt = new Date();
  const expiresAt = new Date(claimedAt.getTime() + claimWindowDays * 86_400_000);
  let claimId: string;
  try {
    claimId = await db
      .insert(candidateOwnershipClaims)
      .values({
        tenantId,
        personId,
        partnerOrgId,
        claimedViaPartnerUserId: partnerUserId,
        claimedViaApplicationId: ingest.applicationId,
        claimedAt,
        expiresAt,
        exclusivityScope: claimScope.exclusivityScope,
        requisitionId: claimScope.requisitionId,
        status: "active",
        releasedReason: null,
      })
      .returning({ id: candidateOwnershipClaims.id })
      .then((rows) => firstOrThrow(rows, "ownership claim insert").id);
  } catch (err) {
    // 23505 = unique_violation — another submission claimed this person
    // first (the partial-unique race guard fired). The tx rolls back.
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? (err as { code?: string }).code
        : undefined;
    if (code === "23505") {
      throw new PartnerSubmissionRefusal("claimed_concurrently");
    }
    throw err;
  }

  await db.insert(candidateDedupAttempts).values({
    tenantId,
    attemptedByPartnerUserId: partnerUserId,
    submittedEmail: candidate.email,
    submittedPhone: candidate.phone,
    matchedPersonId: dedupDecision === "link_existing" ? personId : null,
    decision: dedupDecision,
    decisionReason: dedupReason,
    submissionMetadata,
  });

  // P0.4 — receipt to the submitting partner user, in the SAME tx as
  // the submission it acknowledges (the interview-invitation enqueue's
  // discipline): if the claim insert had lost the race and rolled the
  // tx back, no receipt would exist for a submission that didn't.
  await args.onReceipt(ingest.applicationId);

  return {
    outcome: "created",
    applicationId: ingest.applicationId,
    candidateId: ingest.candidateId,
    claimId,
    personId,
    parseStatus: ingest.parseStatus,
    claimExpiresAt: expiresAt.toISOString(),
  };
}

/**
 * P0.4 — the "we received your submission" receipt to the submitting partner
 * user (template partner.submission_received).
 *
 * Called on the `created` and `added_to_existing` outcomes (never on
 * `duplicate_blocked` — nothing was created, and the block response is the
 * answer). Runs inside the submission's own tx, so the receipt only exists if
 * the submission does; dedup is per application, so the "already on this req"
 * re-submission (which returns the SAME applicationId) silently no-ops
 * instead of mailing twice.
 *
 * Everything here is derived, not passed through: the whole body is
 * best-effort and never throws, because a submission must never fail over its
 * receipt. (Moved from router.ts so the bulk drain sends the same receipt.)
 */
export async function enqueuePartnerSubmissionReceived(
  db: PartnerEmailDb,
  ctx: PartnerEmailLogContext,
  args: {
    tenantId: string;
    requisitionId: string;
    applicationId: string;
    candidateName: string;
    partnerContactName: string;
    partnerEmail: string;
  },
): Promise<void> {
  try {
    const [meta] = await db
      .select({ requisitionTitle: positions.title, companyName: tenants.displayName })
      .from(requisitions)
      .innerJoin(
        positions,
        and(
          eq(positions.tenantId, requisitions.tenantId),
          eq(positions.id, requisitions.positionId),
        ),
      )
      .innerJoin(tenants, eq(tenants.id, requisitions.tenantId))
      .where(and(eq(requisitions.tenantId, args.tenantId), eq(requisitions.id, args.requisitionId)))
      .limit(1);
    if (!meta) return;

    await enqueuePartnerEmail(db, ctx, {
      tenantId: args.tenantId,
      recipientType: "partner",
      recipientEmail: args.partnerEmail,
      templateKey: "partner.submission_received",
      templateData: {
        partnerContactName: args.partnerContactName,
        candidateName: args.candidateName,
        requisitionTitle: meta.requisitionTitle,
        companyName: meta.companyName,
        submittedAtFormatted: formatPartnerEmailDate(new Date()),
      },
      dedupKey: `partner_submission:${args.applicationId}`,
    });
  } catch (err) {
    ctx.log.warn(
      { err, request_id: ctx.requestId, application_id: args.applicationId },
      "enqueuePartnerSubmissionReceived: failed",
    );
  }
}
