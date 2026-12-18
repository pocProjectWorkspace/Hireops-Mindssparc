import { describe, expect, it } from "vitest";
import {
  buildLinkedInSearch,
  buildNaukriSearch,
  coerceSourcingSpec,
  findProtectedTerms,
  PARTNER_SOURCING_BRIEF_UNAVAILABLE,
  partnerGetSourcingBriefInputSchema,
  partnerGetSourcingBriefOutputSchema,
  quoteSearchTerm,
  requisitionSourcingBriefSchema,
  saveRequisitionSourcingBriefInputSchema,
  sourcingSpecSchema,
  toPartnerSourcingBrief,
  type SourcingSpec,
} from "../src/requisition-sourcing-brief";

const REQ = "11111111-1111-4111-8111-111111111111";

const apAnalyst: SourcingSpec = {
  titles: ["Accounts Payable Analyst", "AP Analyst", "P2P Analyst"],
  mustHaveSkills: [
    { name: "Accounts Payable", synonyms: ["AP", "Procure to Pay", "P2P"] },
    { name: "SAP", synonyms: ["SAP FICO", "SAP S/4HANA"] },
    { name: "Vendor reconciliation", synonyms: [] },
  ],
  niceToHaveSkills: ["Ariba", "Excel"],
  minYears: 2,
  maxYears: 5,
  locations: ["Pune", "Bengaluru"],
  targetCompanies: ["Genpact", "Accenture"],
  excludedCompanies: ["Solenis", "Hudson RPO"],
  noticePeriodDaysMax: 60,
};

const minimal: SourcingSpec = {
  titles: ["Analyst"],
  mustHaveSkills: [{ name: "Excel", synonyms: [] }],
  niceToHaveSkills: [],
  minYears: null,
  maxYears: null,
  locations: [],
  targetCompanies: [],
  excludedCompanies: [],
  noticePeriodDaysMax: null,
};

describe("quoteSearchTerm", () => {
  it("leaves a single plain word bare", () => {
    expect(quoteSearchTerm("SAP")).toBe("SAP");
    expect(quoteSearchTerm("  Excel ")).toBe("Excel");
  });

  it("quotes phrases, punctuation and operator words", () => {
    expect(quoteSearchTerm("Accounts Payable")).toBe('"Accounts Payable"');
    expect(quoteSearchTerm("C++")).toBe('"C++"');
    expect(quoteSearchTerm("SAP-FICO")).toBe('"SAP-FICO"');
    expect(quoteSearchTerm("or")).toBe('"or"');
  });

  it("drops quotes and parentheses that would break the boolean", () => {
    expect(quoteSearchTerm('SAP (FICO) "module"')).toBe('"SAP FICO module"');
    expect(quoteSearchTerm('""')).toBe("");
  });
});

describe("buildNaukriSearch", () => {
  it("ANDs titles and each must-have group, ORs synonyms, NOTs excluded companies", () => {
    expect(buildNaukriSearch(apAnalyst)).toEqual({
      keywords:
        '("Accounts Payable Analyst" OR "AP Analyst" OR "P2P Analyst") AND ' +
        '("Accounts Payable" OR AP OR "Procure to Pay" OR P2P) AND ' +
        '(SAP OR "SAP FICO" OR "SAP S/4HANA") AND "Vendor reconciliation" ' +
        'NOT (Solenis OR "Hudson RPO")',
      filters: {
        minExperience: 2,
        maxExperience: 5,
        locations: ["Pune", "Bengaluru"],
        noticePeriodDaysMax: 60,
      },
    });
  });

  it("has no NOT and no parentheses when every list is a single term or empty", () => {
    expect(buildNaukriSearch(minimal)).toEqual({
      keywords: "Analyst AND Excel",
      filters: {
        minExperience: null,
        maxExperience: null,
        locations: [],
        noticePeriodDaysMax: null,
      },
    });
  });

  it("drops a synonym that repeats the skill name, ignoring case", () => {
    const spec = {
      ...minimal,
      mustHaveSkills: [{ name: "Excel", synonyms: ["excel", "MS Excel"] }],
    };
    expect(buildNaukriSearch(spec).keywords).toBe('Analyst AND (Excel OR "MS Excel")');
  });

  it("a single excluded company needs no parentheses", () => {
    expect(buildNaukriSearch({ ...minimal, excludedCompanies: ["Genpact"] }).keywords).toBe(
      "Analyst AND Excel NOT Genpact",
    );
  });
});

describe("buildLinkedInSearch", () => {
  it("keeps titles, places and companies in their own filters", () => {
    expect(buildLinkedInSearch(apAnalyst)).toEqual({
      keywords:
        '("Accounts Payable" OR AP OR "Procure to Pay" OR P2P) AND ' +
        '(SAP OR "SAP FICO" OR "SAP S/4HANA") AND "Vendor reconciliation"',
      titles: ["Accounts Payable Analyst", "AP Analyst", "P2P Analyst"],
      locations: ["Pune", "Bengaluru"],
      companies: ["Genpact", "Accenture"],
      excludedCompanies: ["Solenis", "Hudson RPO"],
      yearsOfExperience: { min: 2, max: 5 },
    });
  });

  it("uses upper-case operators only", () => {
    const { keywords } = buildLinkedInSearch(apAnalyst);
    expect(keywords).not.toMatch(/\b(and|or|not)\b/);
  });

  it("empty optional lists stay empty", () => {
    expect(buildLinkedInSearch(minimal)).toEqual({
      keywords: "Excel",
      titles: ["Analyst"],
      locations: [],
      companies: [],
      excludedCompanies: [],
      yearsOfExperience: { min: null, max: null },
    });
  });
});

describe("findProtectedTerms", () => {
  it("is empty for an ordinary job search", () => {
    expect(findProtectedTerms(apAnalyst)).toEqual([]);
  });

  it("does not flag job terms that only look close", () => {
    const spec: SourcingSpec = {
      ...minimal,
      titles: ["Fresher", "Manager", "Graduate Trainee"],
      mustHaveSkills: [
        { name: "Ageing analysis", synonyms: ["aged debt", "AR ageing"] },
        { name: "Six Sigma Black Belt", synonyms: ["single sign-on"] },
      ],
      niceToHaveSkills: ["Bachelor of Commerce", "Manpower planning", "Human resources"],
    };
    expect(findProtectedTerms(spec)).toEqual([]);
  });

  it("names each protected word once, as written", () => {
    const spec: SourcingSpec = {
      ...minimal,
      titles: ["Young Analyst", "Female AP Analyst", "young graduate"],
      mustHaveSkills: [{ name: "Excel", synonyms: ["Hindu"] }],
      niceToHaveSkills: ["unmarried", "native English speaker"],
      locations: ["Pune, age below 30"],
      excludedCompanies: ["Disabled"],
    };
    expect(findProtectedTerms(spec)).toEqual([
      "Young",
      "Female",
      "Hindu",
      "unmarried",
      "native English speaker",
      "age",
      "Disabled",
    ]);
  });

  it("covers each listed characteristic", () => {
    for (const word of [
      "under 30 years old",
      "fresher under 25",
      "women only",
      "male",
      "marital status",
      "Muslim",
      "caste",
      "nationality",
      "ethnicity",
      "handicapped",
      "pregnant",
    ]) {
      expect(findProtectedTerms({ ...minimal, niceToHaveSkills: [word] }), word).not.toEqual([]);
    }
  });
});

describe("sourcingSpecSchema", () => {
  it("accepts a full spec and trims strings", () => {
    const parsed = sourcingSpecSchema.parse({ ...apAnalyst, titles: ["  AP Analyst "] });
    expect(parsed.titles).toEqual(["AP Analyst"]);
  });

  it("is strict at both levels", () => {
    expect(sourcingSpecSchema.safeParse({ ...apAnalyst, score: 90 }).success).toBe(false);
    expect(
      sourcingSpecSchema.safeParse({
        ...apAnalyst,
        mustHaveSkills: [{ name: "SAP", synonyms: [], weight: 2 }],
      }).success,
    ).toBe(false);
  });

  it("needs a title and a must-have, and caps the lists", () => {
    expect(sourcingSpecSchema.safeParse({ ...minimal, titles: [] }).success).toBe(false);
    expect(sourcingSpecSchema.safeParse({ ...minimal, mustHaveSkills: [] }).success).toBe(false);
    expect(
      sourcingSpecSchema.safeParse({ ...minimal, titles: Array(9).fill("Analyst") }).success,
    ).toBe(false);
    expect(
      sourcingSpecSchema.safeParse({ ...minimal, excludedCompanies: Array(16).fill("X") }).success,
    ).toBe(false);
    expect(sourcingSpecSchema.safeParse({ ...minimal, titles: [" "] }).success).toBe(false);
    expect(sourcingSpecSchema.safeParse({ ...minimal, titles: ["x".repeat(81)] }).success).toBe(
      false,
    );
  });

  it("refuses a minimum above the maximum, and non-whole numbers", () => {
    expect(sourcingSpecSchema.safeParse({ ...minimal, minYears: 6, maxYears: 2 }).success).toBe(
      false,
    );
    expect(sourcingSpecSchema.safeParse({ ...minimal, minYears: 2.5 }).success).toBe(false);
    expect(sourcingSpecSchema.safeParse({ ...minimal, noticePeriodDaysMax: -1 }).success).toBe(
      false,
    );
  });

  it("requires every field (null, not missing)", () => {
    const rest: Partial<SourcingSpec> = { ...minimal };
    delete rest.minYears;
    expect(sourcingSpecSchema.safeParse(rest).success).toBe(false);
  });

  it("coerceSourcingSpec returns null for a stored value that no longer parses", () => {
    expect(coerceSourcingSpec(minimal)).toEqual(minimal);
    expect(coerceSourcingSpec({ titles: ["x"] })).toBeNull();
    expect(coerceSourcingSpec(null)).toBeNull();
  });
});

describe("procedure schemas", () => {
  it("save takes a nullable concurrency token and a valid spec", () => {
    expect(
      saveRequisitionSourcingBriefInputSchema.safeParse({
        requisitionId: REQ,
        updatedAt: null,
        spec: minimal,
      }).success,
    ).toBe(true);
    expect(
      saveRequisitionSourcingBriefInputSchema.safeParse({
        requisitionId: REQ,
        updatedAt: "yesterday",
        spec: minimal,
      }).success,
    ).toBe(false);
  });

  it("the view allows no brief yet", () => {
    expect(
      requisitionSourcingBriefSchema.safeParse({
        requisitionId: REQ,
        status: "none",
        spec: null,
        naukri: null,
        linkedin: null,
        updatedAt: null,
        draftingEnabled: true,
        model: null,
      }).success,
    ).toBe(true);
  });
});

describe("partner view (SRC-A2)", () => {
  const UPDATED = "2026-12-18T04:00:00.000Z";

  it("carries only the derived searches and the nice-to-haves", () => {
    const view = toPartnerSourcingBrief(apAnalyst, UPDATED);
    expect(view).toEqual({
      available: true,
      naukri: buildNaukriSearch(apAnalyst),
      linkedin: buildLinkedInSearch(apAnalyst),
      niceToHaveSkills: ["Ariba", "Excel"],
      updatedAt: UPDATED,
    });
    expect(Object.keys(view).sort()).toEqual(
      ["available", "linkedin", "naukri", "niceToHaveSkills", "updatedAt"].sort(),
    );
    expect(partnerGetSourcingBriefOutputSchema.safeParse(view).success).toBe(true);
  });

  it("is unavailable when the stored spec no longer parses", () => {
    expect(toPartnerSourcingBrief({ titles: [] }, UPDATED)).toEqual(
      PARTNER_SOURCING_BRIEF_UNAVAILABLE,
    );
    expect(toPartnerSourcingBrief(null, null)).toEqual(PARTNER_SOURCING_BRIEF_UNAVAILABLE);
  });

  it("the unavailable shape is a valid output", () => {
    expect(
      partnerGetSourcingBriefOutputSchema.safeParse(PARTNER_SOURCING_BRIEF_UNAVAILABLE).success,
    ).toBe(true);
  });

  it("refuses staff-side fields in the output", () => {
    const view = toPartnerSourcingBrief(apAnalyst, UPDATED);
    for (const extra of [
      { model: "claude" },
      { promptVersion: "v1" },
      { editedByMembershipId: REQ },
      { spec: apAnalyst },
    ]) {
      expect(partnerGetSourcingBriefOutputSchema.safeParse({ ...view, ...extra }).success).toBe(
        false,
      );
    }
  });

  it("does not hand back the caller's array", () => {
    const view = toPartnerSourcingBrief(apAnalyst, UPDATED);
    view.niceToHaveSkills.push("mutated");
    expect(apAnalyst.niceToHaveSkills).toEqual(["Ariba", "Excel"]);
  });

  it("input needs a uuid", () => {
    expect(partnerGetSourcingBriefInputSchema.safeParse({ requisitionId: REQ }).success).toBe(true);
    expect(partnerGetSourcingBriefInputSchema.safeParse({ requisitionId: "x" }).success).toBe(
      false,
    );
  });
});
