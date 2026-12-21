import { describe, expect, it } from "vitest";
import {
  countPartnerBulkResults,
  PARTNER_BULK_CV_MAX_FILES,
  parseFoundOnField,
  parsePartnerBulkAttestation,
  partnerBulkFitsCap,
  partnerBulkItemFromOutcome,
  partnerBulkRefusalReason,
  partnerGetBulkCvBatchOutputSchema,
  toPartnerBulkItemView,
  type BulkCvItemStatus,
} from "../src";

const view = (
  status: BulkCvItemStatus,
  outcomeDetail: string | null,
  failureReason: string | null,
) => toPartnerBulkItemView({ status, outcomeDetail, failureReason });

describe("upload fields", () => {
  it("found on: blank is 'not from a search', a board is kept, anything else refused", () => {
    expect(parseFoundOnField(null)).toEqual({ ok: true, foundOn: null });
    expect(parseFoundOnField("  ")).toEqual({ ok: true, foundOn: null });
    expect(parseFoundOnField("naukri_resdex")).toEqual({ ok: true, foundOn: "naukri_resdex" });
    expect(parseFoundOnField("linkedin_recruiter")).toEqual({
      ok: true,
      foundOn: "linkedin_recruiter",
    });
    expect(parseFoundOnField("naukri")).toEqual({ ok: false, error: "invalid_found_on" });
  });

  it("attestation: both statements literally true and a 1-40 char version, like single submit", () => {
    const ok = { consentAttested: "true", ownershipAcknowledged: "true", consentVersion: "v1" };
    expect(parsePartnerBulkAttestation(ok)).toEqual({ ok: true, consentVersion: "v1" });
    expect(parsePartnerBulkAttestation({ ...ok, consentAttested: null })).toEqual({
      ok: false,
      error: "consent_required",
    });
    expect(parsePartnerBulkAttestation({ ...ok, consentAttested: "yes" }).ok).toBe(false);
    expect(parsePartnerBulkAttestation({ ...ok, ownershipAcknowledged: "false" })).toEqual({
      ok: false,
      error: "ownership_acknowledgement_required",
    });
    expect(parsePartnerBulkAttestation({ ...ok, consentVersion: "" })).toEqual({
      ok: false,
      error: "invalid_consent_version",
    });
    expect(parsePartnerBulkAttestation({ ...ok, consentVersion: "x".repeat(41) }).ok).toBe(false);
  });

  it("caps a batch at 50 files, cumulative across requests", () => {
    expect(PARTNER_BULK_CV_MAX_FILES).toBe(50);
    expect(partnerBulkFitsCap(0, 50)).toBe(true);
    expect(partnerBulkFitsCap(0, 51)).toBe(false);
    expect(partnerBulkFitsCap(40, 10)).toBe(true);
    expect(partnerBulkFitsCap(40, 11)).toBe(false);
    expect(partnerBulkFitsCap(0, 21, 20)).toBe(false);
  });
});

describe("decision → stored item", () => {
  it("maps each single-submit outcome", () => {
    expect(partnerBulkItemFromOutcome({ outcome: "created" })).toEqual({
      status: "created",
      outcomeDetail: "partner_submitted",
    });
    expect(
      partnerBulkItemFromOutcome({ outcome: "added_to_existing", alreadyOnThisReq: false }),
    ).toEqual({ status: "created", outcomeDetail: "added_to_existing_claim" });
    expect(
      partnerBulkItemFromOutcome({ outcome: "added_to_existing", alreadyOnThisReq: true }),
    ).toEqual({ status: "duplicate", outcomeDetail: "already_submitted_by_you" });
    expect(
      partnerBulkItemFromOutcome({ outcome: "duplicate_blocked", blockedDaysAgo: 12 }),
    ).toEqual({
      status: "duplicate",
      outcomeDetail: "duplicate_blocked:12",
    });
  });

  it("refusal reasons carry only the cooling-off end date", () => {
    expect(partnerBulkRefusalReason("cooling_off", "2027-01-05")).toBe(
      "cooling_off_until:2027-01-05",
    );
    expect(partnerBulkRefusalReason("cooling_off", null)).toBe("cooling_off");
    expect(partnerBulkRefusalReason("cooling_off", "garbage")).toBe("cooling_off");
    expect(partnerBulkRefusalReason("claimed_concurrently")).toBe("claimed_concurrently");
    expect(partnerBulkRefusalReason("requisition_not_accepting")).toBe("requisition_not_accepting");
    expect(partnerBulkRefusalReason("requisition_not_assigned")).toBe("requisition_not_assigned");
  });
});

describe("stored item → partner wording", () => {
  it("round-trips every outcome to the right result", () => {
    for (const [o, result] of [
      [{ outcome: "created" as const }, "submitted"],
      [{ outcome: "added_to_existing" as const, alreadyOnThisReq: false }, "already_yours"],
      [{ outcome: "added_to_existing" as const, alreadyOnThisReq: true }, "already_yours"],
      [{ outcome: "duplicate_blocked" as const, blockedDaysAgo: 3 }, "duplicate"],
    ] as const) {
      const item = partnerBulkItemFromOutcome(o);
      expect(view(item.status, item.outcomeDetail, null).result).toBe(result);
    }
  });

  it("a blocked file says how many days ago, and nothing about who", () => {
    const v = view("duplicate", "duplicate_blocked:1", null);
    expect(v.result).toBe("duplicate");
    expect(v.message).toContain("submitted 1 day ago");
    expect(view("duplicate", "duplicate_blocked:9", null).message).toContain("9 days ago");
    expect(v.message.toLowerCase()).not.toContain("partner ");
    expect(v.message.toLowerCase()).not.toContain("agency");
  });

  it("refusals and unreadable files", () => {
    expect(view("failed", null, "cooling_off_until:2027-01-05")).toEqual({
      result: "refused",
      message: "This candidate was recently declined and can be submitted again from 2027-01-05.",
    });
    expect(view("failed", null, "claimed_concurrently").result).toBe("refused");
    expect(view("failed", null, "requisition_not_accepting").result).toBe("refused");
    expect(view("failed", null, "requisition_not_assigned").result).toBe("refused");
    expect(view("failed", null, "partner_access_revoked").result).toBe("refused");
    expect(view("failed", null, "unreadable_cv").result).toBe("unreadable");
    expect(view("failed", null, "no_contact_details").message).toContain("No email");
    expect(view("skipped", null, "not_a_cv_type").result).toBe("unreadable");
    expect(view("duplicate", "same_file_in_batch", null).result).toBe("duplicate");
  });

  it("never shows raw error text", () => {
    const v = view("failed", null, 'error: relation "x" violates constraint tenant 1234');
    expect(v).toEqual({ result: "unreadable", message: "This file could not be processed." });
    expect(view("skipped", null, "something_new").message).toBe("This file could not be used.");
  });

  it("queued and parsing are pending", () => {
    expect(view("queued", null, null).result).toBe("pending");
    expect(view("parsing", null, null).result).toBe("pending");
    // A queued retry after a transient failure keeps the old reason; still pending.
    expect(view("queued", null, "unreadable_cv").result).toBe("pending");
  });

  it("counts by result", () => {
    const counts = countPartnerBulkResults([
      { result: "submitted" },
      { result: "submitted" },
      { result: "duplicate" },
      { result: "pending" },
    ]);
    expect(counts).toEqual({
      total: 4,
      pending: 1,
      submitted: 2,
      already_yours: 0,
      duplicate: 1,
      refused: 0,
      unreadable: 0,
    });
  });

  it("the get-batch output schema is strict (nothing extra rides along)", () => {
    const base = {
      batch: {
        id: "11111111-1111-4111-8111-111111111111",
        requisitionId: "22222222-2222-4222-8222-222222222222",
        createdAt: "2026-12-18T00:00:00.000Z",
        foundOn: null,
        counts: countPartnerBulkResults([]),
        done: true,
      },
      items: [],
    };
    expect(partnerGetBulkCvBatchOutputSchema.safeParse(base).success).toBe(true);
    expect(
      partnerGetBulkCvBatchOutputSchema.safeParse({
        ...base,
        batch: { ...base.batch, partnerOrgId: "x" },
      }).success,
    ).toBe(false);
  });
});
