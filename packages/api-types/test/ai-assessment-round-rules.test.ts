/**
 * AIA-FIX-1 — how an AI assessment round is labelled, and whether booking a
 * round moves the application's stage.
 */
import { describe, expect, it } from "vitest";
import { interviewRoundLabel, roundSchedulingSyncsStage } from "../src/ai-interview";

describe("interviewRoundLabel", () => {
  it("shows an AI assessment by name only, whatever its round number", () => {
    expect(
      interviewRoundLabel({ roundNumber: 2, roundName: "AI assessment", mode: "ai_async" }),
    ).toBe("AI assessment");
  });

  it("keeps 'Round N · name' for every other mode", () => {
    expect(interviewRoundLabel({ roundNumber: 1, roundName: "Technical", mode: "video" })).toBe(
      "Round 1 · Technical",
    );
    expect(interviewRoundLabel({ roundNumber: 3, roundName: "HR", mode: null })).toBe(
      "Round 3 · HR",
    );
  });

  it("takes the caller's separator", () => {
    expect(
      interviewRoundLabel({ roundNumber: 2, roundName: "Panel", mode: "in_person" }, ", "),
    ).toBe("Round 2, Panel");
  });
});

describe("roundSchedulingSyncsStage", () => {
  it("an AI assessment never moves the stage", () => {
    expect(roundSchedulingSyncsStage("ai_async")).toBe(false);
  });

  it("human rounds keep the forward-only sync", () => {
    for (const mode of ["video", "phone", "in_person", undefined, null]) {
      expect(roundSchedulingSyncsStage(mode)).toBe(true);
    }
  });
});
