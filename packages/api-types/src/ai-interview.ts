/**
 * N4.2 — the wire + storage contract for `ai_interview_sessions.questions`.
 *
 * `packages/db/src/schema/ai-interview-sessions.ts` stores `questions` as
 * jsonb and describes it as "an ordered array, one entry per question, each
 * carrying the question text AND THE RUBRIC KEY IT PROBES". This file is that
 * shape, and it lands here rather than beside the prompt because it is a WIRE
 * contract: the generation call writes it, the recruiter's review screen
 * (N4.3) reads it, the candidate surface (N4.3) walks it one question at a
 * time, and the evidence report (N4.4) joins on its `rubricKey`.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * WHY `rubricKey` IS THE LOAD-BEARING FIELD
 * ─────────────────────────────────────────────────────────────────────────
 * It is not decoration and it is not free text. It names a criterion in
 * `interviews.scorecard_criteria_snapshot` (0102) — the resolved, ordered
 * [{key,label}] a HUMAN panellist is scored against on that same round,
 * frozen at schedule time. Reusing that vocabulary instead of inventing a
 * parallel one is what lets the evidence report speak in the same terms as a
 * human scorecard.
 *
 * The consequence is that a key which does not exist on the round is not a
 * cosmetic defect: it is a question whose evidence has nowhere to land, and it
 * would surface in N4.4 as a rubric line that silently never gets covered. So
 * the generation path VALIDATES every key against the round's rubric and
 * discards the whole set if one does not match, rather than storing it and
 * discovering the mismatch two tickets downstream. The schema here cannot do
 * that check (it has no rubric to check against) — it only guarantees the
 * field is present and shaped like a key.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * NOTE THE ABSENCE — the same one the table and 0116 declare
 * ─────────────────────────────────────────────────────────────────────────
 * A question carries text and a rubric key. It carries NO score, NO weight,
 * NO difficulty, NO "ideal answer", NO "what good looks like", NO model
 * answer and NO pass mark, and `.strict()` is what makes that enforceable
 * rather than merely intended. An ideal-answer field is an answer key: the
 * next ticket would grade against it, and the platform's position is that the
 * AI round produces EVIDENCE while a human advances or rejects (GDPR Art. 22,
 * EU AI Act Annex III). Questions probe; humans judge. A future ticket must
 * not read this omission as a gap to fill.
 */

import { z } from "zod";

/**
 * How many questions one AI round asks.
 *
 * The floor is 5 because all four code-default rubrics
 * (`SCORECARD_CRITERIA`) carry exactly five criteria, and a set smaller than
 * the rubric guarantees a criterion the round never had a chance to cover —
 * which reads in the evidence report as a gap in the CANDIDATE rather than in
 * the question set. The ceiling is 10 because an async answer runs ~2–3
 * minutes of recorded speech, so ten questions is a ~30-minute first round:
 * the same duration the build plan's §6 costs ASR against, and about as much
 * unattended recording as it is fair to ask of a candidate.
 *
 * These bound BOTH the model's output and what may be stored, so a settings
 * change or a chatty provider cannot land a 40-question round in a jsonb
 * column nobody re-reads.
 */
export const AI_INTERVIEW_QUESTION_COUNT_MIN = 5;
export const AI_INTERVIEW_QUESTION_COUNT_MAX = 10;

/** A single question's text budget. Long enough for a scenario stem, short
 * enough that a candidate can hold it in their head while recording. */
export const AI_INTERVIEW_QUESTION_PROMPT_MAX = 600;

/**
 * One question in the frozen set.
 *
 * `key` is assigned SERVER-SIDE (`q1`, `q2`, …) rather than by the model. It
 * is the stable id N4.3's turn state and N4.4's evidence rows point at, so it
 * must be predictable and collision-free; a model-chosen slug is neither.
 * Ordering is the array's, not the key's — the key exists to be referenced,
 * not sorted on.
 *
 * `rubricKey` matches `scorecard_criteria_snapshot[].key`, which 0102 writes
 * from `ScorecardCriterion.key` — snake_case identifiers like
 * `technical_depth`. The pattern is enforced here so a label ("Technical
 * depth") can never be stored where a key belongs.
 */
export const aiInterviewQuestionSchema = z
  .object({
    key: z.string().regex(/^q[1-9][0-9]*$/),
    prompt: z.string().min(1).max(AI_INTERVIEW_QUESTION_PROMPT_MAX),
    rubricKey: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z0-9_]+$/),
  })
  .strict();
export type AiInterviewQuestion = z.infer<typeof aiInterviewQuestionSchema>;

/**
 * The whole `questions` column.
 *
 * EMPTY IS NOT VALID, unlike `interview_transcripts.segments`. The row is
 * created BY the generation call, so an empty array could only ever be a lie
 * — the table header says exactly that about the NOT NULL with no default.
 */
export const aiInterviewQuestionsSchema = z
  .array(aiInterviewQuestionSchema)
  .min(1)
  .max(AI_INTERVIEW_QUESTION_COUNT_MAX);
export type AiInterviewQuestions = z.infer<typeof aiInterviewQuestionsSchema>;

/**
 * A stored `questions` jsonb coerced back to the typed shape, tolerating a
 * malformed value (returns []). The `coerceScorecardCriteria` posture: a read
 * path must not throw because a row written by an older shape went stale, and
 * the caller can tell "no questions" from "questions" perfectly well.
 */
export function coerceAiInterviewQuestions(value: unknown): AiInterviewQuestion[] {
  if (!Array.isArray(value)) return [];
  const out: AiInterviewQuestion[] = [];
  for (const item of value) {
    const parsed = aiInterviewQuestionSchema.safeParse(item);
    if (parsed.success) out.push(parsed.data);
  }
  return out;
}

/**
 * The session status ladder, mirroring `ai_interview_sessions_status_check`.
 * Kept in lockstep with the CHECK by hand — the 0119 header's reasoning for
 * text + CHECK over a pgEnum (HANDOVER reality #114) applies to the zod side
 * too: a stale enum here means the API rejects what the database accepts.
 */
export const AI_INTERVIEW_SESSION_STATUSES = [
  "draft",
  "approved",
  "issued",
  "in_progress",
  "submitted",
  "expired",
  "cancelled",
] as const;
export const aiInterviewSessionStatusSchema = z.enum(AI_INTERVIEW_SESSION_STATUSES);
export type AiInterviewSessionStatus = z.infer<typeof aiInterviewSessionStatusSchema>;

/* ──────────────────────────── the integrity log ─────────────────────────── */

/**
 * AI-INT-1 — `ai_interview_sessions.integrity_events` (0121).
 *
 * What the candidate page notes while a round is in progress: leaving or
 * re-entering full screen, the tab going hidden / visible, the window losing /
 * regaining focus. THAT IS THE WHOLE LIST. Nothing else about the candidate's
 * screen or device is captured, and the disclosure (v2) tells them so.
 *
 * These are SIGNALS FOR A HUMAN REVIEWER, shown next to the answers. They are
 * never an input to an automated decision — the same evidence-not-verdict
 * stance as the rest of the AI round (build plan §5). A tab switch has a dozen
 * innocent explanations and only a person can weigh them.
 *
 * `at` is the SERVER's receive time and is the authoritative timestamp;
 * `clientAt` is the browser's own clock, kept because events are batched and
 * the gap between them is what a reviewer reads, but never trusted alone.
 * `awayMs` rides on the RETURN events (tab_visible / window_focus /
 * fullscreen_enter): how long the candidate was gone.
 */
export const AI_INTERVIEW_INTEGRITY_EVENT_TYPES = [
  "fullscreen_exit",
  "fullscreen_enter",
  "tab_hidden",
  "tab_visible",
  "window_blur",
  "window_focus",
] as const;
export type AiInterviewIntegrityEventType = (typeof AI_INTERVIEW_INTEGRITY_EVENT_TYPES)[number];

export function isAiInterviewIntegrityEventType(v: unknown): v is AiInterviewIntegrityEventType {
  return (
    typeof v === "string" && (AI_INTERVIEW_INTEGRITY_EVENT_TYPES as readonly string[]).includes(v)
  );
}

/** Upper bound on one `awayMs` — a day. Anything longer is not a measurement. */
export const AI_INTERVIEW_INTEGRITY_AWAY_MS_MAX = 86_400_000;

export interface AiInterviewIntegrityEvent {
  type: AiInterviewIntegrityEventType;
  /** ISO, server clock — when the API received the event. */
  at: string;
  /** ISO, browser clock — when the page observed it. Context, not authority. */
  clientAt?: string | null;
  /** Return events only: how long the candidate was away. */
  awayMs?: number | null;
  /** The question on screen when it happened (`questions[].key`). */
  questionKey?: string | null;
}

/**
 * A stored `integrity_events` coerced back to the typed shape, dropping any
 * entry that does not parse. `coerceAiInterviewQuestions`' posture: a read
 * path must not throw because a stored row went stale.
 */
export function coerceIntegrityEvents(value: unknown): AiInterviewIntegrityEvent[] {
  if (!Array.isArray(value)) return [];
  const out: AiInterviewIntegrityEvent[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const e = item as Record<string, unknown>;
    if (!isAiInterviewIntegrityEventType(e.type) || typeof e.at !== "string") continue;
    out.push({
      type: e.type,
      at: e.at,
      clientAt: typeof e.clientAt === "string" ? e.clientAt : null,
      awayMs: typeof e.awayMs === "number" && Number.isFinite(e.awayMs) ? e.awayMs : null,
      questionKey: typeof e.questionKey === "string" ? e.questionKey : null,
    });
  }
  return out;
}

export const aiInterviewIntegritySummarySchema = z.object({
  fullscreenExits: z.number().int().nonnegative(),
  /** tab_hidden + window_blur — every time attention left the page. */
  tabSwitches: z.number().int().nonnegative(),
  /** Sum of `awayMs` on the return events. */
  totalAwayMs: z.number().int().nonnegative(),
  /** Every event in the log, of any type. */
  events: z.number().int().nonnegative(),
});
export type AiInterviewIntegritySummary = z.infer<typeof aiInterviewIntegritySummarySchema>;

const RETURN_EVENTS: ReadonlySet<AiInterviewIntegrityEventType> = new Set([
  "tab_visible",
  "window_focus",
  "fullscreen_enter",
]);

/**
 * The integrity log as a reviewer reads it at a glance. Pure; shared by the
 * API (which builds the recruiter card) and anything in the portal that wants
 * to re-derive it from raw events.
 *
 * Deliberately simple counts, not a "risk" figure: a number that looked like
 * a score would invite being used as one. `totalAwayMs` can double-count a
 * stretch where the candidate was both out of full screen and on another tab —
 * acceptable for a glance line, and the raw events carry the detail.
 */
export function summariseIntegrity(
  events: readonly AiInterviewIntegrityEvent[],
): AiInterviewIntegritySummary {
  let fullscreenExits = 0;
  let tabSwitches = 0;
  let totalAwayMs = 0;
  for (const e of events) {
    if (e.type === "fullscreen_exit") fullscreenExits += 1;
    if (e.type === "tab_hidden" || e.type === "window_blur") tabSwitches += 1;
    if (RETURN_EVENTS.has(e.type) && typeof e.awayMs === "number" && Number.isFinite(e.awayMs)) {
      totalAwayMs += Math.max(0, Math.round(e.awayMs));
    }
  }
  return { fullscreenExits, tabSwitches, totalAwayMs, events: events.length };
}

/**
 * The session as the API hands it to the recruiter's review screen.
 *
 * `rubric` rides along deliberately. Every question names a criterion by KEY,
 * and a reviewer needs the LABEL to judge whether the question actually
 * probes what it claims to — resolving that mapping in the browser would mean
 * a second round trip whose answer could disagree with the one the questions
 * were validated against.
 *
 * The approval legs (`approvedByMembershipId` / `approvedByName` /
 * `approvedAt` / `questionsFrozenAt`) are on the wire because they are the
 * point of the surface: a human's name against the question set a candidate
 * was asked is precisely the fact a regulator or a rejected candidate would
 * ask about, and it should be visible rather than only auditable.
 *
 * `model` / `promptVersion` stamp the GENERATION call. They are nullable
 * because the columns are.
 *
 * There is no score, rating or recommendation field here either. See the
 * header.
 */
export const aiInterviewSessionCardSchema = z.object({
  sessionId: z.string().uuid(),
  interviewId: z.string().uuid(),
  status: aiInterviewSessionStatusSchema,
  questions: aiInterviewQuestionsSchema,
  /** The round's resolved rubric — what `questions[].rubricKey` points into. */
  rubric: z.array(z.object({ key: z.string(), label: z.string() })),
  questionsFrozenAt: z.string().nullable(),
  approvedByMembershipId: z.string().uuid().nullable(),
  approvedByName: z.string().nullable(),
  approvedAt: z.string().nullable(),
  /** Generation provenance — the model that answered, not the one requested. */
  model: z.string().nullable(),
  promptVersion: z.string().nullable(),
  /**
   * AI-INT-1 — the integrity log summarised for a human reviewer. Null when
   * nothing was recorded AND the round is not one a candidate has been in
   * (in_progress / submitted), so "no data yet" and "nothing happened" stay
   * distinguishable. Signals only — see `summariseIntegrity`.
   */
  integrity: aiInterviewIntegritySummarySchema.nullable(),
  /** AIA-TIMER-1 — when the candidate began (after consent) and finished. */
  startedAt: z.string().nullable(),
  submittedAt: z.string().nullable(),
  /** The limit frozen at send (0141); null = untimed. */
  timeLimitMinutes: z.number().int().nullable(),
  /**
   * Set when the clock ran out (the deadline instant). A fact for the
   * reviewer — never a score, never an input to the evidence report.
   */
  timedOutAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AiInterviewSessionCard = z.infer<typeof aiInterviewSessionCardSchema>;

/* ─────────────────────────── the evidence report ────────────────────────── */

/**
 * AI-INT-2 (build plan N4.4) — `ai_interview_evidence.evidence` (0121).
 *
 * What the candidate SAID in a submitted AI round, organised against the
 * round's own rubric. Written by the evidence drain in apps/workers, validated
 * against this schema BEFORE the write, and read by the recruiter review
 * surface (next ticket).
 *
 * ─────────────────────────────────────────────────────────────────────────
 * NOTE THE ABSENCE — the same one 0121 declares on the table
 * ─────────────────────────────────────────────────────────────────────────
 * There is NO score, NO rating, NO rank, NO pass/fail, NO hire/no-hire and NO
 * recommendation field here, at any depth, and `.strict()` on every object is
 * what makes that enforceable rather than intended. The vocabularies below
 * are deliberately DESCRIPTIVE of the words, not EVALUATIVE of the person:
 *
 *   relevance — does the answer's content address the question that was asked?
 *   coverage  — does the answer's content speak to this rubric criterion?
 *   knockout  — did the candidate state something that confirms or
 *               contradicts the requirement, or not mention it?
 *
 * None of them says whether the answer was GOOD. A human reads the quotes and
 * decides (build plan §5; GDPR Art. 22; EU AI Act Annex III). A future ticket
 * must not read the omission as a gap to fill.
 *
 * EVERY QUOTE IS VERIFIED. The drain drops any quote that is not a verbatim
 * substring of that question's answer (under whitespace / case / typographic
 * punctuation normalisation) before it is stored, and records how many it
 * dropped in `meta.quotesDropped`. A quote in this column is therefore
 * something the candidate actually said or typed, not a model's paraphrase.
 */

export const AI_INTERVIEW_EVIDENCE_VERSION = 1 as const;

export const AI_INTERVIEW_RELEVANCE_VALUES = [
  "addresses",
  "partially_addresses",
  "off_topic",
  "no_answer",
] as const;
export const aiInterviewRelevanceSchema = z.enum(AI_INTERVIEW_RELEVANCE_VALUES);
export type AiInterviewRelevance = z.infer<typeof aiInterviewRelevanceSchema>;

export const AI_INTERVIEW_COVERAGE_VALUES = ["covered", "partial", "not_covered"] as const;
export const aiInterviewCoverageSchema = z.enum(AI_INTERVIEW_COVERAGE_VALUES);
export type AiInterviewCoverage = z.infer<typeof aiInterviewCoverageSchema>;

export const AI_INTERVIEW_KNOCKOUT_STATUS_VALUES = [
  "confirmed",
  "contradicted",
  "not_mentioned",
] as const;
export const aiInterviewKnockoutStatusSchema = z.enum(AI_INTERVIEW_KNOCKOUT_STATUS_VALUES);
export type AiInterviewKnockoutStatus = z.infer<typeof aiInterviewKnockoutStatusSchema>;

/** Length bounds shared by the model-output schema and the stored schema. */
export const AI_INTERVIEW_EVIDENCE_LIMITS = {
  relevanceNoteMax: 280,
  rubricNoteMax: 240,
  quoteMax: 300,
  quotesPerRubricMax: 3,
  summaryMax: 600,
  knockoutQuestionMax: 1000,
} as const;

/** One rubric criterion as evidenced by ONE answer. */
export const aiInterviewRubricEvidenceSchema = z
  .object({
    /** `scorecard_criteria_snapshot[].key` — the same vocabulary as a human scorecard. */
    rubricKey: z.string().min(1).max(64),
    coverage: aiInterviewCoverageSchema,
    /** Factual, about the content only. */
    note: z.string().max(AI_INTERVIEW_EVIDENCE_LIMITS.rubricNoteMax),
    /** VERBATIM from that question's answer — verified before storage. */
    quotes: z
      .array(z.string().min(1).max(AI_INTERVIEW_EVIDENCE_LIMITS.quoteMax))
      .max(AI_INTERVIEW_EVIDENCE_LIMITS.quotesPerRubricMax),
  })
  .strict();
export type AiInterviewRubricEvidence = z.infer<typeof aiInterviewRubricEvidenceSchema>;

export const aiInterviewQuestionEvidenceSchema = z
  .object({
    /** `questions[].key` — q1..qN. */
    questionKey: z.string().regex(/^q[1-9][0-9]*$/),
    /** How the answer was given; null when the question was not answered. */
    answerMode: z.enum(["voice", "typed"]).nullable(),
    /**
     * voice only — offset (ms) into the round recording of the first
     * transcript segment of this answer, for click-to-seek. Null for typed
     * answers, unanswered questions, and voice answers with no transcript.
     */
    answerStartMs: z.number().int().nonnegative().nullable(),
    /**
     * true when the answer was spoken but its words could not be recovered
     * (the transcript failed, or the browser did not report where the answer
     * sits on the recording). Evidence for that answer is then ABSENT — which
     * is a fact about the pipeline, never about the candidate.
     */
    transcriptUnavailable: z.boolean(),
    relevance: aiInterviewRelevanceSchema,
    relevanceNote: z.string().max(AI_INTERVIEW_EVIDENCE_LIMITS.relevanceNoteMax),
    rubric: z.array(aiInterviewRubricEvidenceSchema),
  })
  .strict();
export type AiInterviewQuestionEvidence = z.infer<typeof aiInterviewQuestionEvidenceSchema>;

export const aiInterviewKnockoutEvidenceSchema = z
  .object({
    /** The requisition knockout's `question_text`. Its threshold is never here. */
    question: z.string().min(1).max(AI_INTERVIEW_EVIDENCE_LIMITS.knockoutQuestionMax),
    status: aiInterviewKnockoutStatusSchema,
    /** Verbatim from some answer, or null. Verified before storage. */
    quote: z.string().min(1).max(AI_INTERVIEW_EVIDENCE_LIMITS.quoteMax).nullable(),
    /** The answer the quote came from, when known. */
    questionKey: z
      .string()
      .regex(/^q[1-9][0-9]*$/)
      .nullable(),
  })
  .strict();
export type AiInterviewKnockoutEvidence = z.infer<typeof aiInterviewKnockoutEvidenceSchema>;

export const aiInterviewEvidenceMetaSchema = z
  .object({
    /** Quotes the model returned that were NOT verbatim and so were not stored. */
    quotesDropped: z.number().int().nonnegative(),
    /** Questions with usable answer text (typed, or a recovered voice answer). */
    answeredCount: z.number().int().nonnegative(),
    questionCount: z.number().int().nonnegative(),
  })
  .strict();
export type AiInterviewEvidenceMeta = z.infer<typeof aiInterviewEvidenceMetaSchema>;

/** The whole `ai_interview_evidence.evidence` jsonb. */
export const aiInterviewEvidenceSchema = z
  .object({
    version: z.literal(AI_INTERVIEW_EVIDENCE_VERSION),
    questions: z.array(aiInterviewQuestionEvidenceSchema),
    knockouts: z.array(aiInterviewKnockoutEvidenceSchema),
    /** Factual recap of what was covered. No judgement words. */
    summary: z.string().max(AI_INTERVIEW_EVIDENCE_LIMITS.summaryMax),
    meta: aiInterviewEvidenceMetaSchema,
  })
  .strict();
export type AiInterviewEvidence = z.infer<typeof aiInterviewEvidenceSchema>;

/** The `ai_interview_evidence.status` ladder, mirroring its CHECK (0121). */
export const AI_INTERVIEW_EVIDENCE_STATUSES = [
  "pending",
  "processing",
  "done",
  "failed",
  "skipped",
] as const;
export type AiInterviewEvidenceStatus = (typeof AI_INTERVIEW_EVIDENCE_STATUSES)[number];

// ─────────────────────────────────────────────────────────────────────────
// Round labelling and stage rules for the AI assessment (`ai_async`) round
// ─────────────────────────────────────────────────────────────────────────

/** The interview mode of an AI assessment round. */
export const AI_ASSESSMENT_MODE = "ai_async" as const;

/**
 * How a round is labelled for recruiters and candidates. An AI assessment can
 * be sent before (or without) the rounds numbered ahead of it, so "Round 2 ·
 * AI assessment" for a candidate who never had a Round 1 reads as a missing
 * round. It shows its name only; every other mode keeps "Round N · name".
 */
export function interviewRoundLabel(
  round: { roundNumber: number; roundName: string; mode: string | null | undefined },
  separator = " · ",
): string {
  if (round.mode === AI_ASSESSMENT_MODE) return round.roundName;
  return `Round ${round.roundNumber}${separator}${round.roundName}`;
}

/**
 * Whether booking a round moves the application's stage forward
 * (syncStageForRound and its SQL twin). An AI assessment does not: sending it
 * is a screening step, not the panel interview the stage names. Human rounds
 * keep the forward-only sync.
 */
export function roundSchedulingSyncsStage(mode: string | null | undefined): boolean {
  return mode !== AI_ASSESSMENT_MODE;
}
