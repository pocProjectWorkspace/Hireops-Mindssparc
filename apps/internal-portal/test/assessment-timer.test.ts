/**
 * AIA-TIMER-1 — the candidate countdown's arithmetic.
 */
import { describe, expect, it } from "vitest";
import {
  formatRemaining,
  remainingOnServerClock,
  timerWarning,
} from "../src/app/interviews/ai/[token]/assessment-timer";

describe("remainingOnServerClock", () => {
  it("counts down on the server's clock, not the device's", () => {
    // The device is 10 minutes fast: it must not lose those 10 minutes.
    const serverNow = "2026-12-18T10:00:00.000Z";
    const deadline = "2026-12-18T10:30:00.000Z";
    const receivedAt = Date.parse("2026-12-18T10:10:00.000Z");
    expect(remainingOnServerClock({ deadline, serverNow, receivedAt, now: receivedAt })).toBe(
      30 * 60_000,
    );
    expect(
      remainingOnServerClock({ deadline, serverNow, receivedAt, now: receivedAt + 60_000 }),
    ).toBe(29 * 60_000);
  });

  it("never goes below zero", () => {
    expect(
      remainingOnServerClock({
        deadline: "2026-12-18T10:00:00.000Z",
        serverNow: "2026-12-18T10:05:00.000Z",
        receivedAt: 0,
        now: 0,
      }),
    ).toBe(0);
  });
});

describe("formatRemaining", () => {
  it("formats minutes and hours, rounding up", () => {
    expect(formatRemaining(30 * 60_000)).toBe("30:00");
    expect(formatRemaining(245_000)).toBe("4:05");
    expect(formatRemaining(3_723_000)).toBe("1:02:03");
    expect(formatRemaining(1)).toBe("0:01");
    expect(formatRemaining(0)).toBe("0:00");
  });
});

describe("timerWarning", () => {
  it("warns at five minutes and at one minute", () => {
    expect(timerWarning(5 * 60_000 + 1)).toBeNull();
    expect(timerWarning(5 * 60_000)).toBe("five_minutes");
    expect(timerWarning(60_001)).toBe("five_minutes");
    expect(timerWarning(60_000)).toBe("one_minute");
    expect(timerWarning(0)).toBe("one_minute");
  });
});
