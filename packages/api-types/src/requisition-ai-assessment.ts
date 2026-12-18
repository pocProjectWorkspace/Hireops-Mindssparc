/**
 * The AI assessment set up for one requisition: a shared question set (AI
 * drafts, a person edits and approves once), the mix of question categories,
 * and the CV-screening cut-off that picks who is sent it.
 *
 * `category` lives here only. The per-candidate session keeps the original
 * strict `aiInterviewQuestionSchema`, so the worker and evidence report are
 * unaffected by it.
 */

import { z } from "zod";
import { applicationStageSchema, type ApplicationStage } from "./enums";
import {
  AI_INTERVIEW_QUESTION_COUNT_MAX,
  aiInterviewQuestionSchema,
  type AiInterviewQuestion,
} from "./ai-interview";
import { CLOSED_APPLICATION_STAGES, bulkMoveSelectionSchema } from "./candidate-list";
import {
  AI_ASSESSMENT_TIME_LIMIT_MAX_MINUTES,
  AI_ASSESSMENT_TIME_LIMIT_MIN_MINUTES,
} from "./ai-assessment-clock";

export const AI_ASSESSMENT_CATEGORIES = ["technical", "communication", "aptitude"] as const;
export const aiAssessmentCategorySchema = z.enum(AI_ASSESSMENT_CATEGORIES);
export type AiAssessmentCategory = z.infer<typeof aiAssessmentCategorySchema>;

const mixCount = z.number().int().min(0).max(AI_INTERVIEW_QUESTION_COUNT_MAX);
export const aiAssessmentMixSchema = z.object({
  technical: mixCount,
  communication: mixCount,
  aptitude: mixCount,
});
export type AiAssessmentMix = z.infer<typeof aiAssessmentMixSchema>;

export function aiAssessmentMixTotal(mix: AiAssessmentMix): number {
  return mix.technical + mix.communication + mix.aptitude;
}

export const aiAssessmentQuestionSchema = aiInterviewQuestionSchema
  .extend({ category: aiAssessmentCategorySchema })
  .strict();
export type AiAssessmentQuestion = z.infer<typeof aiAssessmentQuestionSchema>;

/** Stored jsonb → typed, dropping entries that no longer parse. */
export function coerceAiAssessmentQuestions(value: unknown): AiAssessmentQuestion[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = aiAssessmentQuestionSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/** The copy frozen onto a candidate's session: no category, keys renumbered. */
export function toSessionQuestions(
  questions: readonly AiAssessmentQuestion[],
): AiInterviewQuestion[] {
  return questions.map((q, i) => ({
    key: `q${i + 1}`,
    prompt: q.prompt,
    rubricKey: q.rubricKey,
  }));
}

/* ───────────────────────────── the cut-off ───────────────────────────── */

const cutoffValue = z.number().int().min(1).max(100).nullable();
/** Null = that check is not used. When both are set a candidate needs both. */
export const aiAssessmentCutoffSchema = z.object({
  aiScore: cutoffValue,
  mustHavePct: cutoffValue,
});
export type AiAssessmentCutoff = z.infer<typeof aiAssessmentCutoffSchema>;

export interface AiAssessmentScreening {
  aiScore: number | null;
  mustHavesMet: number | null;
  mustHavesTotal: number | null;
}

/** An unscreened candidate never meets a cut-off that needs the screening. */
export function meetsAiAssessmentCutoff(
  c: AiAssessmentScreening,
  cut: AiAssessmentCutoff,
): boolean {
  if (cut.aiScore !== null && (c.aiScore === null || c.aiScore < cut.aiScore)) return false;
  if (cut.mustHavePct !== null) {
    if (c.mustHavesMet === null || !c.mustHavesTotal) return false;
    if (c.mustHavesMet * 100 < cut.mustHavePct * c.mustHavesTotal) return false;
  }
  return true;
}

/* ───────────────────────────── procedures ───────────────────────────── */

const requisitionIdInput = z.object({ requisitionId: z.string().uuid() });

export const requisitionAiAssessmentSchema = z.object({
  requisitionId: z.string().uuid(),
  /** The plan's AI assessment round, or null when the plan has none. */
  round: z.object({ roundNumber: z.number().int(), roundName: z.string() }).nullable(),
  /** `none` = nothing has been set up yet; the other fields are defaults. */
  status: z.enum(["none", "draft", "approved"]),
  mix: aiAssessmentMixSchema,
  questions: z.array(aiAssessmentQuestionSchema),
  rubric: z.array(z.object({ key: z.string(), label: z.string() })),
  /** Questions citing a criterion the round's scorecard no longer has. */
  staleQuestionKeys: z.array(z.string()),
  cutoff: aiAssessmentCutoffSchema,
  /** AIA-TIMER-1 — minutes a candidate has once they start (default 30). */
  timeLimitMinutes: z.number().int(),
  approvedByName: z.string().nullable(),
  approvedAt: z.string().nullable(),
  /** Concurrency token: pass it back when saving or approving. */
  updatedAt: z.string().nullable(),
  /** The tenant's AI-question switch; off = write questions by hand. */
  questionsEnabled: z.boolean(),
  questionCountMin: z.number().int(),
  questionCountMax: z.number().int(),
  defaultExpiryDays: z.number().int(),
});
export type RequisitionAiAssessmentView = z.infer<typeof requisitionAiAssessmentSchema>;

export const getRequisitionAiAssessmentInputSchema = requisitionIdInput;

export const generateRequisitionAiQuestionsInputSchema = requisitionIdInput.extend({
  mix: aiAssessmentMixSchema,
});

export const saveRequisitionAiQuestionsInputSchema = requisitionIdInput.extend({
  updatedAt: z.string().datetime().nullable(),
  questions: z
    .array(aiAssessmentQuestionSchema.omit({ key: true }))
    .min(1)
    .max(AI_INTERVIEW_QUESTION_COUNT_MAX),
});

export const approveRequisitionAiQuestionsInputSchema = requisitionIdInput.extend({
  updatedAt: z.string().datetime(),
});

/** AIA-TIMER-1 — no concurrency token: the limit is not part of the approval. */
export const setRequisitionAiTimeLimitInputSchema = requisitionIdInput.extend({
  timeLimitMinutes: z
    .number()
    .int()
    .min(AI_ASSESSMENT_TIME_LIMIT_MIN_MINUTES)
    .max(AI_ASSESSMENT_TIME_LIMIT_MAX_MINUTES),
});

export const previewAiAssessmentCandidatesInputSchema = requisitionIdInput.extend({
  cutoff: aiAssessmentCutoffSchema,
});
export const aiAssessmentCandidateSchema = z.object({
  applicationId: z.string().uuid(),
  name: z.string(),
  stage: applicationStageSchema,
  /** Omitted when the tenant hides the score. */
  aiScore: z.number().nullable().optional(),
  mustHavesMet: z.number().int().nullable(),
  mustHavesTotal: z.number().int().nullable(),
});
export type AiAssessmentCandidate = z.infer<typeof aiAssessmentCandidateSchema>;
export const previewAiAssessmentCandidatesOutputSchema = z.object({
  /** Meet the cut-off and can be sent the round now. */
  matching: z.number().int(),
  /** The first AI_ASSESSMENT_SEND_MAX of them, best screening result first. */
  candidates: z.array(aiAssessmentCandidateSchema),
  /** Could be sent the round but are under the cut-off. */
  belowCutoff: z.number().int(),
  /** Could be sent the round but the CV isn't screened yet. */
  notScreened: z.number().int(),
  alreadySent: z.number().int(),
});
export type PreviewAiAssessmentCandidatesOutput = z.infer<
  typeof previewAiAssessmentCandidatesOutputSchema
>;

/** One request's worth of rounds + emails. */
export const AI_ASSESSMENT_SEND_MAX = 100;

export const sendAiAssessmentsInputSchema = z.object({
  selection: bulkMoveSelectionSchema,
  expiresInDays: z.number().int().min(1).max(30).optional(),
  /**
   * Set when sending from a requisition by cut-off: re-checked on the server
   * and remembered on the requisition. Absent for a hand-picked selection.
   */
  cutoff: requisitionIdInput.extend(aiAssessmentCutoffSchema.shape).optional(),
});
export type SendAiAssessmentsInput = z.infer<typeof sendAiAssessmentsInputSchema>;

export const aiAssessmentSkipReasonSchema = z.enum([
  "not_found",
  "requisition_closed",
  "not_set_up",
  "closed",
  "past_stage",
  "already_sent",
  "below_cutoff",
  "no_email",
  "error",
]);
export type AiAssessmentSkipReason = z.infer<typeof aiAssessmentSkipReasonSchema>;

/**
 * Why a candidate at `stage` cannot be sent an AI assessment round that belongs
 * to `belongsToStage` (tech_interview for most rounds, hr_round for an HR-template
 * round): closed, or already beyond that stage. null = the stage allows it.
 * The server's per-row skip and the portal's bulk bar share this rule.
 */
export function aiAssessmentStageBlock(
  stage: ApplicationStage,
  belongsToStage: ApplicationStage,
): "closed" | "past_stage" | null {
  if (CLOSED_APPLICATION_STAGES.has(stage)) return "closed";
  const order = applicationStageSchema.options;
  return order.indexOf(stage) > order.indexOf(belongsToStage) ? "past_stage" : null;
}

export const sendAiAssessmentsOutputSchema = z.object({
  requested: z.number().int(),
  sent: z.number().int(),
  results: z.array(
    z.object({
      applicationId: z.string().uuid(),
      status: z.enum(["sent", "skipped"]),
      skipReason: aiAssessmentSkipReasonSchema.nullable(),
    }),
  ),
});
export type SendAiAssessmentsOutput = z.infer<typeof sendAiAssessmentsOutputSchema>;
