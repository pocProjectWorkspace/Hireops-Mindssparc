import { describe, expect, it } from "vitest";
import { decideOfferStageGate } from "../src/lib/hr-round-gate";

describe("decideOfferStageGate", () => {
  it("allows when the HR round assessment recommends proceed", () => {
    expect(
      decideOfferStageGate({ hrAssessmentRecommendation: "proceed", submittedScorecards: [] }),
    ).toEqual({ allowed: true });
  });

  it("refuses on a hold/reject HR assessment even with positive scorecards", () => {
    const d = decideOfferStageGate({
      hrAssessmentRecommendation: "hold",
      submittedScorecards: [{ roundNumber: 1, recommendation: "strong_yes" }],
    });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.message).toContain("recommends 'hold'");
  });

  it("refuses with no HR assessment and no submitted scorecard", () => {
    const d = decideOfferStageGate({ hrAssessmentRecommendation: null, submittedScorecards: [] });
    expect(d.allowed).toBe(false);
    if (!d.allowed) expect(d.message).toContain("submitted interview scorecard is required");
  });

  it("allows on a submitted positive scorecard when there is no HR assessment", () => {
    expect(
      decideOfferStageGate({
        hrAssessmentRecommendation: null,
        submittedScorecards: [{ roundNumber: 1, recommendation: "yes" }],
      }),
    ).toEqual({ allowed: true });
  });

  it("refuses when the latest round has a 'no', even alongside a 'yes'", () => {
    const d = decideOfferStageGate({
      hrAssessmentRecommendation: null,
      submittedScorecards: [
        { roundNumber: 1, recommendation: "yes" },
        { roundNumber: 1, recommendation: "no" },
      ],
    });
    expect(d.allowed).toBe(false);
  });

  it("refuses when the latest round is only 'hold'", () => {
    const d = decideOfferStageGate({
      hrAssessmentRecommendation: null,
      submittedScorecards: [{ roundNumber: 1, recommendation: "hold" }],
    });
    expect(d.allowed).toBe(false);
  });

  it("judges only the latest scored round", () => {
    expect(
      decideOfferStageGate({
        hrAssessmentRecommendation: null,
        submittedScorecards: [
          { roundNumber: 1, recommendation: "no" },
          { roundNumber: 2, recommendation: "strong_yes" },
        ],
      }),
    ).toEqual({ allowed: true });
    expect(
      decideOfferStageGate({
        hrAssessmentRecommendation: null,
        submittedScorecards: [
          { roundNumber: 1, recommendation: "yes" },
          { roundNumber: 2, recommendation: "no" },
        ],
      }).allowed,
    ).toBe(false);
  });
});
