/**
 * The AI assessment time limit (migration 0141): pure clock rules shared by
 * the API (enforcement + lazy finalise) and the candidate page (countdown).
 *
 * The deadline is `startedAt + timeLimitMinutes`. A session with no limit
 * (NULL — every non-assessment AI interview and every session sent before
 * 0141) never times out; a session not yet started has no deadline.
 *
 * Running out of time is a fact for the human reviewer. It is never a score
 * and never an input to the evidence report's criteria.
 */

export const AI_ASSESSMENT_TIME_LIMIT_DEFAULT_MINUTES = 30;
export const AI_ASSESSMENT_TIME_LIMIT_MIN_MINUTES = 5;
export const AI_ASSESSMENT_TIME_LIMIT_MAX_MINUTES = 180;
/** The choices offered on the recruiter card. */
export const AI_ASSESSMENT_TIME_LIMIT_OPTIONS = [15, 20, 30, 45, 60, 90] as const;
/** An answer or submit this long after the deadline is still accepted. */
export const AI_ASSESSMENT_GRACE_SECONDS = 30;

export interface AiAssessmentClockInput {
  startedAt: Date | string | null;
  timeLimitMinutes: number | null;
  now: Date;
}

export interface AiAssessmentClock {
  /** False when there is no limit or the candidate has not started. */
  timed: boolean;
  deadline: Date | null;
  /** Milliseconds until the deadline, floored at 0; null when untimed. */
  remainingMs: number | null;
  /** The deadline has passed (the candidate's clock shows zero). */
  pastDeadline: boolean;
  /** The grace has passed too: the server refuses writes and finalises. */
  pastGrace: boolean;
}

export function aiAssessmentClock(input: AiAssessmentClockInput): AiAssessmentClock {
  const { timeLimitMinutes, now } = input;
  if (timeLimitMinutes === null || input.startedAt === null) {
    return {
      timed: false,
      deadline: null,
      remainingMs: null,
      pastDeadline: false,
      pastGrace: false,
    };
  }
  const startedAt = input.startedAt instanceof Date ? input.startedAt : new Date(input.startedAt);
  const deadline = new Date(startedAt.getTime() + timeLimitMinutes * 60_000);
  const diff = deadline.getTime() - now.getTime();
  return {
    timed: true,
    deadline,
    remainingMs: Math.max(0, diff),
    pastDeadline: diff <= 0,
    pastGrace: diff < -AI_ASSESSMENT_GRACE_SECONDS * 1000,
  };
}
