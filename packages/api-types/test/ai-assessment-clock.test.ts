/**
 * AIA-TIMER-1 — the AI assessment deadline, grace and remaining time.
 */
import { describe, expect, it } from "vitest";
import { AI_ASSESSMENT_GRACE_SECONDS, aiAssessmentClock } from "../src/ai-assessment-clock";

const startedAt = new Date("2026-12-18T10:00:00.000Z");
const deadline = new Date("2026-12-18T10:30:00.000Z");
const at = (ms: number) => new Date(deadline.getTime() + ms);

describe("aiAssessmentClock", () => {
  it("never times out without a limit", () => {
    const c = aiAssessmentClock({
      startedAt,
      timeLimitMinutes: null,
      now: new Date("2027-01-01T00:00:00.000Z"),
    });
    expect(c).toEqual({
      timed: false,
      deadline: null,
      remainingMs: null,
      pastDeadline: false,
      pastGrace: false,
    });
  });

  it("has no deadline before the candidate starts", () => {
    const c = aiAssessmentClock({ startedAt: null, timeLimitMinutes: 30, now: at(3_600_000) });
    expect(c.timed).toBe(false);
    expect(c.deadline).toBeNull();
    expect(c.pastGrace).toBe(false);
  });

  it("puts the deadline at startedAt + the limit, accepting an ISO string", () => {
    const c = aiAssessmentClock({
      startedAt: startedAt.toISOString(),
      timeLimitMinutes: 30,
      now: startedAt,
    });
    expect(c.deadline?.toISOString()).toBe(deadline.toISOString());
    expect(c.remainingMs).toBe(30 * 60_000);
  });

  it("is still running just before the deadline", () => {
    const c = aiAssessmentClock({ startedAt, timeLimitMinutes: 30, now: at(-1) });
    expect(c.remainingMs).toBe(1);
    expect(c.pastDeadline).toBe(false);
    expect(c.pastGrace).toBe(false);
  });

  it("is past the deadline but inside the grace at zero and up to the grace edge", () => {
    for (const ms of [0, 1, AI_ASSESSMENT_GRACE_SECONDS * 1000]) {
      const c = aiAssessmentClock({ startedAt, timeLimitMinutes: 30, now: at(ms) });
      expect(c.remainingMs).toBe(0);
      expect(c.pastDeadline).toBe(true);
      expect(c.pastGrace).toBe(false);
    }
  });

  it("is past the grace after it", () => {
    const c = aiAssessmentClock({
      startedAt,
      timeLimitMinutes: 30,
      now: at(AI_ASSESSMENT_GRACE_SECONDS * 1000 + 1),
    });
    expect(c.pastDeadline).toBe(true);
    expect(c.pastGrace).toBe(true);
    expect(c.remainingMs).toBe(0);
  });
});
