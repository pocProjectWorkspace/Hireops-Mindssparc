import { describe, expect, it } from "vitest";
import {
  aiAssessmentCutoffSchema,
  aiAssessmentMixTotal,
  aiAssessmentStageBlock,
  coerceAiAssessmentQuestions,
  meetsAiAssessmentCutoff,
  saveRequisitionAiQuestionsInputSchema,
  sendAiAssessmentsInputSchema,
  toSessionQuestions,
  type AiAssessmentQuestion,
} from "../src/requisition-ai-assessment";

const REQ = "11111111-1111-4111-8111-111111111111";
const APP = "22222222-2222-4222-8222-222222222222";

const screened = (aiScore: number | null, met: number | null, total: number | null) => ({
  aiScore,
  mustHavesMet: met,
  mustHavesTotal: total,
});

describe("meetsAiAssessmentCutoff", () => {
  it("passes everyone when no check is used", () => {
    const none = { aiScore: null, mustHavePct: null };
    expect(meetsAiAssessmentCutoff(screened(null, null, null), none)).toBe(true);
    expect(meetsAiAssessmentCutoff(screened(12, 0, 4), none)).toBe(true);
  });

  it("AI score: at the cut-off passes, below fails, unscored fails", () => {
    const cut = { aiScore: 70, mustHavePct: null };
    expect(meetsAiAssessmentCutoff(screened(70, null, null), cut)).toBe(true);
    expect(meetsAiAssessmentCutoff(screened(69.9, null, null), cut)).toBe(false);
    expect(meetsAiAssessmentCutoff(screened(null, 4, 4), cut)).toBe(false);
  });

  it("must-haves: compares the share met, without rounding it up", () => {
    const cut = { aiScore: null, mustHavePct: 75 };
    expect(meetsAiAssessmentCutoff(screened(null, 3, 4), cut)).toBe(true);
    expect(meetsAiAssessmentCutoff(screened(null, 2, 3), cut)).toBe(false);
    expect(meetsAiAssessmentCutoff(screened(null, 5, 5), cut)).toBe(true);
  });

  it("must-haves: a CV that isn't screened, or a role with none, never meets it", () => {
    const cut = { aiScore: null, mustHavePct: 50 };
    expect(meetsAiAssessmentCutoff(screened(95, null, null), cut)).toBe(false);
    expect(meetsAiAssessmentCutoff(screened(95, 0, 0), cut)).toBe(false);
  });

  it("needs both when both are set", () => {
    const cut = { aiScore: 70, mustHavePct: 100 };
    expect(meetsAiAssessmentCutoff(screened(80, 4, 4), cut)).toBe(true);
    expect(meetsAiAssessmentCutoff(screened(80, 3, 4), cut)).toBe(false);
    expect(meetsAiAssessmentCutoff(screened(60, 4, 4), cut)).toBe(false);
  });
});

describe("cut-off and send input", () => {
  it("a cut-off is 1–100 or null; 0 is not a way to say 'not used'", () => {
    expect(aiAssessmentCutoffSchema.safeParse({ aiScore: null, mustHavePct: 100 }).success).toBe(
      true,
    );
    for (const bad of [0, 101, 70.5]) {
      expect(aiAssessmentCutoffSchema.safeParse({ aiScore: bad, mustHavePct: null }).success).toBe(
        false,
      );
    }
  });

  it("send accepts a hand-picked selection with or without a cut-off", () => {
    const selection = { mode: "ids", applicationIds: [APP] };
    expect(sendAiAssessmentsInputSchema.safeParse({ selection }).success).toBe(true);
    expect(
      sendAiAssessmentsInputSchema.safeParse({
        selection,
        expiresInDays: 7,
        cutoff: { requisitionId: REQ, aiScore: 70, mustHavePct: null },
      }).success,
    ).toBe(true);
    expect(sendAiAssessmentsInputSchema.safeParse({ selection, expiresInDays: 31 }).success).toBe(
      false,
    );
  });
});

describe("question set", () => {
  const questions: AiAssessmentQuestion[] = [
    {
      key: "q7",
      prompt: "How do you match an invoice?",
      rubricKey: "skills",
      category: "technical",
    },
    {
      key: "q2",
      prompt: "A vendor disputes a payment.",
      rubricKey: "comms",
      category: "communication",
    },
  ];

  it("the copy frozen for a candidate has no category and is renumbered in order", () => {
    expect(toSessionQuestions(questions)).toEqual([
      { key: "q1", prompt: "How do you match an invoice?", rubricKey: "skills" },
      { key: "q2", prompt: "A vendor disputes a payment.", rubricKey: "comms" },
    ]);
  });

  it("stored questions that no longer parse are dropped, not thrown on", () => {
    expect(coerceAiAssessmentQuestions(null)).toEqual([]);
    expect(
      coerceAiAssessmentQuestions([
        questions[0],
        { key: "q2", prompt: "No category", rubricKey: "skills" },
        { ...questions[1], score: 5 },
      ]),
    ).toEqual([questions[0]]);
  });

  it("saving takes questions without keys and refuses a score field", () => {
    const base = { requisitionId: REQ, updatedAt: null };
    const q = { prompt: "Explain a three-way match.", rubricKey: "skills", category: "technical" };
    expect(
      saveRequisitionAiQuestionsInputSchema.safeParse({ ...base, questions: [q] }).success,
    ).toBe(true);
    expect(
      saveRequisitionAiQuestionsInputSchema.safeParse({ ...base, questions: [] }).success,
    ).toBe(false);
    expect(
      saveRequisitionAiQuestionsInputSchema.safeParse({
        ...base,
        questions: [{ ...q, modelAnswer: "…" }],
      }).success,
    ).toBe(false);
  });

  it("mix total", () => {
    expect(aiAssessmentMixTotal({ technical: 3, communication: 1, aptitude: 2 })).toBe(6);
  });
});

describe("aiAssessmentStageBlock (STAGE-FIX-1: shared by server skip + bulk bar)", () => {
  it("allows up to the round's stage, blocks past it and closed", () => {
    expect(aiAssessmentStageBlock("shortlisted", "tech_interview")).toBeNull();
    expect(aiAssessmentStageBlock("tech_interview", "tech_interview")).toBeNull();
    expect(aiAssessmentStageBlock("hr_round", "tech_interview")).toBe("past_stage");
    expect(aiAssessmentStageBlock("offer_drafted", "tech_interview")).toBe("past_stage");
    expect(aiAssessmentStageBlock("hr_round", "hr_round")).toBeNull();
    expect(aiAssessmentStageBlock("offer_accepted", "hr_round")).toBe("past_stage");
    expect(aiAssessmentStageBlock("withdrawn", "tech_interview")).toBe("closed");
    expect(aiAssessmentStageBlock("recruiter_rejected", "hr_round")).toBe("closed");
  });
});
