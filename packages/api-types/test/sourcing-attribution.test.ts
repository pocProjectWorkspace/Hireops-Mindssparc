import { describe, expect, it } from "vitest";
import {
  groupFoundOnCounts,
  isSourcingFoundOn,
  partnerGetFoundOnCountsOutputSchema,
  partnerSubmitCandidateInputSchema,
  requisitionFoundOnCountsSchema,
  SOURCING_FOUND_ON,
  sourcingFoundOnLabel,
  toPartnerFoundOnCounts,
} from "../src";

const REQ = "11111111-1111-4111-8111-111111111111";
const HUDSON = "22222222-2222-4222-8222-222222222222";
const ACME = "33333333-3333-4333-8333-333333333333";

describe("found-on values", () => {
  it("are the two boards, each a valid applications.source_detail", () => {
    expect([...SOURCING_FOUND_ON]).toEqual(["naukri_resdex", "linkedin_recruiter"]);
    for (const k of SOURCING_FOUND_ON) expect(k).toMatch(/^[a-z0-9_]{1,40}$/);
  });

  it("label the boards and nothing else", () => {
    expect(sourcingFoundOnLabel("naukri_resdex")).toBe("Naukri Resdex");
    expect(sourcingFoundOnLabel("linkedin_recruiter")).toBe("LinkedIn Recruiter");
    expect(sourcingFoundOnLabel("naukri")).toBeNull();
    expect(sourcingFoundOnLabel(null)).toBeNull();
    expect(isSourcingFoundOn("linkedin")).toBe(false);
  });
});

describe("partnerSubmitCandidate foundOn", () => {
  const base = {
    requisitionId: REQ,
    resumeUploadKey: "resumes/x.pdf",
    candidate: { fullName: "A B", email: "a@b.co", phone: "+919876543210" },
    consentAttested: true,
    ownershipAcknowledged: true,
    consentVersion: "v1",
  };

  it("is optional", () => {
    expect(partnerSubmitCandidateInputSchema.safeParse(base).success).toBe(true);
  });

  it("accepts a board and refuses anything else", () => {
    expect(
      partnerSubmitCandidateInputSchema.safeParse({ ...base, foundOn: "naukri_resdex" }).success,
    ).toBe(true);
    expect(
      partnerSubmitCandidateInputSchema.safeParse({ ...base, foundOn: "naukri" }).success,
    ).toBe(false);
  });
});

describe("groupFoundOnCounts", () => {
  it("splits by holder, tenant first then partners by name, and totals by board", () => {
    const out = groupFoundOnCounts(REQ, [
      { sourceDetail: "naukri_resdex", sourcePartnerId: HUDSON, partnerName: "Hudson", n: 4 },
      { sourceDetail: "linkedin_recruiter", sourcePartnerId: HUDSON, partnerName: "Hudson", n: 1 },
      { sourceDetail: "naukri_resdex", sourcePartnerId: ACME, partnerName: "Acme", n: 2 },
      { sourceDetail: "linkedin_recruiter", sourcePartnerId: null, partnerName: null, n: 3 },
    ]);
    expect(requisitionFoundOnCountsSchema.safeParse(out).success).toBe(true);
    expect(out.holders.map((h) => h.name ?? h.holder)).toEqual(["tenant", "Acme", "Hudson"]);
    expect(out.holders[0]).toEqual({
      holder: "tenant",
      partnerOrgId: null,
      name: null,
      counts: { naukri_resdex: 0, linkedin_recruiter: 3 },
      total: 3,
    });
    expect(out.holders[2]?.counts).toEqual({ naukri_resdex: 4, linkedin_recruiter: 1 });
    expect(out.holders[2]?.total).toBe(5);
    expect(out.totals).toEqual({ naukri_resdex: 6, linkedin_recruiter: 4 });
  });

  it("ignores rows that are not a found-on board and zero rows", () => {
    const out = groupFoundOnCounts(REQ, [
      { sourceDetail: "naukri", sourcePartnerId: null, partnerName: null, n: 9 },
      { sourceDetail: null, sourcePartnerId: HUDSON, partnerName: "Hudson", n: 9 },
      { sourceDetail: "naukri_resdex", sourcePartnerId: ACME, partnerName: "Acme", n: 0 },
    ]);
    expect(out.holders).toEqual([]);
    expect(out.totals).toEqual({ naukri_resdex: 0, linkedin_recruiter: 0 });
  });
});

describe("partner found-on counts", () => {
  it("counts only board rows", () => {
    expect(
      toPartnerFoundOnCounts([
        { sourceDetail: "naukri_resdex", n: 2 },
        { sourceDetail: "linkedin_recruiter", n: 5 },
        { sourceDetail: "indeed", n: 7 },
      ]),
    ).toEqual({ naukri_resdex: 2, linkedin_recruiter: 5 });
  });

  it("output is strict: no other holder's numbers can ride along", () => {
    const ok = { available: true, counts: { naukri_resdex: 1, linkedin_recruiter: 0 } };
    expect(partnerGetFoundOnCountsOutputSchema.safeParse(ok).success).toBe(true);
    expect(
      partnerGetFoundOnCountsOutputSchema.safeParse({ ...ok, tenantCounts: ok.counts }).success,
    ).toBe(false);
    expect(
      partnerGetFoundOnCountsOutputSchema.safeParse({
        ...ok,
        counts: { ...ok.counts, otherPartners: 3 },
      }).success,
    ).toBe(false);
  });
});
