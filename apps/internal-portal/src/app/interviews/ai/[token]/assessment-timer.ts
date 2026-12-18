/**
 * AIA-TIMER-1 — the candidate page's countdown arithmetic. Pure, so it can be
 * unit-tested without a browser.
 *
 * The server is the authority: every view carries the `deadline` and the
 * server's `serverNow`. The page measures how far its own clock is from the
 * server's at the moment the view arrived and counts down on that corrected
 * clock, so a device set to the wrong time cannot add or remove minutes.
 */

/** Milliseconds left on the server's clock, floored at 0. */
export function remainingOnServerClock(input: {
  deadline: string;
  serverNow: string;
  /** Device clock (ms) when the view carrying `serverNow` arrived. */
  receivedAt: number;
  /** Device clock (ms) now. */
  now: number;
}): number {
  const offset = Date.parse(input.serverNow) - input.receivedAt;
  return Math.max(0, Date.parse(input.deadline) - (input.now + offset));
}

/** 29:59 · 4:05 · 1:02:03 — rounded UP, so zero shows only when time is up. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export type TimerWarning = "five_minutes" | "one_minute" | null;

/** Which calm warning applies at this remaining time, if any. */
export function timerWarning(ms: number): TimerWarning {
  if (ms <= 60_000) return "one_minute";
  if (ms <= 5 * 60_000) return "five_minutes";
  return null;
}

/** What the screen-reader live region says when a warning starts. */
export function warningAnnouncement(w: Exclude<TimerWarning, null>): string {
  return w === "one_minute"
    ? "One minute left. Your answers will be sent automatically when time is up."
    : "Five minutes left.";
}
