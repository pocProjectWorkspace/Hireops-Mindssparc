/**
 * The offer-stage gate (HROPS-01), as a pure decision.
 *
 * A candidate may move FORWARD into the offer stages when either:
 *   1. an HR round assessment exists and recommends "proceed", or
 *   2. no HR round assessment exists, and the most recent interview round that
 *      has submitted scorecards carries at least one positive recommendation
 *      (strong_yes / yes) and no "no".
 *
 * An HR round assessment that exists always wins: "hold" or "reject" refuses the
 * move even when the scorecards are positive, because it is the later, explicit
 * HR verdict. Scorecards are only the fallback for teams that do not fill a
 * separate HR assessment.
 */

export type HrAssessmentRecommendation = "proceed" | "hold" | "reject" | (string & {});

export interface SubmittedScorecard {
  roundNumber: number;
  /** interview_feedback.recommendation — only submitted rows are passed in. */
  recommendation: string | null;
}

export type OfferGateDecision = { allowed: true } | { allowed: false; message: string };

const POSITIVE = new Set(["strong_yes", "yes"]);

export function decideOfferStageGate(args: {
  hrAssessmentRecommendation: HrAssessmentRecommendation | null;
  submittedScorecards: readonly SubmittedScorecard[];
}): OfferGateDecision {
  const { hrAssessmentRecommendation, submittedScorecards } = args;

  if (hrAssessmentRecommendation !== null) {
    if (hrAssessmentRecommendation === "proceed") return { allowed: true };
    return {
      allowed: false,
      message: `HR round assessment recommends '${hrAssessmentRecommendation}', not 'proceed' — the candidate cannot be advanced to the offer stage until the HR round assessment recommends proceeding.`,
    };
  }

  const scored = submittedScorecards.filter((s) => s.recommendation !== null);
  if (scored.length === 0) {
    return {
      allowed: false,
      message:
        "A submitted interview scorecard is required — submit the interview scorecard with a positive recommendation, or save an HR round assessment recommending 'proceed', before moving this candidate to the offer stage.",
    };
  }

  const latestRound = Math.max(...scored.map((s) => s.roundNumber));
  const latest = scored.filter((s) => s.roundNumber === latestRound);
  if (latest.some((s) => s.recommendation === "no")) {
    return {
      allowed: false,
      message:
        "The latest interview round has a scorecard recommending 'no' — the candidate cannot be moved to the offer stage unless an HR round assessment recommends 'proceed'.",
    };
  }
  if (!latest.some((s) => s.recommendation !== null && POSITIVE.has(s.recommendation))) {
    return {
      allowed: false,
      message:
        "The latest interview round has no scorecard recommending 'yes' — the candidate cannot be moved to the offer stage unless an HR round assessment recommends 'proceed'.",
    };
  }
  return { allowed: true };
}
