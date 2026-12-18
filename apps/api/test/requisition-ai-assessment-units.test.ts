/**
 * AI assessment per requisition: the pure parts.
 *
 * NO DATABASE. The modules under test import @hireops/db, which only needs a
 * DATABASE_URL to exist, so run this with a dummy one:
 *   DATABASE_URL=postgres://x:y@127.0.0.1:1/x npx vitest run test/requisition-ai-assessment-units.test.ts
 */
import { describe, expect, it } from "vitest";
import type { ScorecardCriterion } from "@hireops/api-types";
import {
  buildAiInterviewQuestionsPrompt,
  type BuildAiInterviewQuestionsPromptInput,
} from "../src/lib/ai-interview-questions";
import {
  fitQuestionsToMix,
  requisitionAiQuestionsAiSchema,
} from "../src/lib/requisition-ai-assessment";

describe("fitQuestionsToMix", () => {
  const mix = { technical: 3, communication: 1, aptitude: 2 };
  const cat = { t: "technical", c: "communication", a: "aptitude" } as const;
  const make = (cats: string) =>
    [...cats].map((c, i) => ({ id: i, category: cat[c as keyof typeof cat] }));
  const ids = (cats: string) => fitQuestionsToMix(make(cats), mix)?.map((q) => q.id) ?? null;

  it("keeps a draft that already matches", () => {
    expect(ids("tttcaa")).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("drops the extras of a category, keeping the first ones in order", () => {
    // The first live run: 8 questions came back for a mix of 6.
    expect(ids("tttcaatt")).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ids("catatcta")).toEqual([0, 1, 2, 3, 4, 6]);
  });

  it("is null when a category came back short", () => {
    expect(ids("ttttaa")).toBeNull();
    expect(ids("tttca")).toBeNull();
  });
});

const rubric = [
  { key: "skills", label: "Job skills" },
  { key: "comms", label: "Communication" },
] as ScorecardCriterion[];

const base: BuildAiInterviewQuestionsPromptInput = {
  roleTitle: "Accounts Payable Analyst",
  roundName: "AI assessment",
  competencyFocus: [],
  rubric,
  jdText: "Process vendor invoices and reconcile statements.",
  skills: [{ skillName: "Invoice processing", isRequired: true }],
  knockouts: [],
  questionCount: 6,
};

describe("question prompt with a category mix", () => {
  it("without a mix the per-round prompt says nothing about categories", () => {
    const { system, user } = buildAiInterviewQuestionsPrompt(base);
    expect(system).not.toContain("category");
    expect(user).not.toContain("QUESTION MIX");
    expect(user).not.toContain('"category"');
  });

  it("with a mix it asks for exactly that many of each, and for a category per question", () => {
    const { system, user } = buildAiInterviewQuestionsPrompt({
      ...base,
      mix: { technical: 3, communication: 1, aptitude: 2 },
    });
    expect(user).toContain("QUESTION MIX");
    expect(user).toContain("  - technical: 3");
    expect(user).toContain("  - communication: 1");
    expect(user).toContain("  - aptitude: 2");
    expect(user).toContain('"category": "technical" | "communication" | "aptitude"');
    expect(user).toContain("exactly 6 items, as many rubric keys covered as that allows");
    expect(user).toContain("Never write more than this total");
    // The governance line: content, not delivery; reasoning, not a test of the person.
    expect(system).toContain("never accent, fluency or style");
    expect(system).toContain("never a puzzle, an IQ test or a personality question");
  });
});

describe("AI response schema", () => {
  const q = (n: number) => ({
    prompt: `Question ${n}?`,
    rubricKey: "skills",
    category: "technical",
  });
  const five = [1, 2, 3, 4, 5].map(q);

  it("accepts 5 to 10 categorised questions", () => {
    expect(requisitionAiQuestionsAiSchema.safeParse({ questions: five }).success).toBe(true);
    expect(requisitionAiQuestionsAiSchema.safeParse({ questions: five.slice(1) }).success).toBe(
      false,
    );
  });

  it("refuses a score, a model answer or an unknown category", () => {
    for (const extra of [{ score: 5 }, { modelAnswer: "x" }, { category: "personality" }]) {
      expect(
        requisitionAiQuestionsAiSchema.safeParse({
          questions: [...five.slice(1), { ...q(9), ...extra }],
        }).success,
      ).toBe(false);
    }
  });
});
