/**
 * The AI assessment set up for one requisition (migration 0139): a shared
 * question set that AI drafts and a person edits and approves once, and the
 * cut-off that picks who is sent it.
 *
 * Reads and edits use the service-role client with an explicit tenant_id on
 * every statement, like ai-interview-questions.ts. `attachApprovedQuestions`
 * and `issueAttachedSession` use the caller's tenant-bound transaction
 * instead, because the interview they write against was inserted in that same
 * transaction and is not visible to any other connection yet.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, eq } from "drizzle-orm";
import {
  aiInterviewSessions,
  interviews,
  requisitionAiAssessments,
  type TenantBoundDb,
} from "@hireops/db";
import { hashToken, signLink } from "@hireops/notifications";
import { getAIClient, resolveTenantAiSettingsDb } from "@hireops/ai-client";
import {
  AI_INTERVIEW_QUESTION_COUNT_MAX,
  AI_INTERVIEW_QUESTION_COUNT_MIN,
  AI_INTERVIEW_QUESTION_PROMPT_MAX,
  AI_ASSESSMENT_TIME_LIMIT_DEFAULT_MINUTES,
  aiAssessmentCategorySchema,
  aiAssessmentMixSchema,
  aiAssessmentMixTotal,
  coerceAiAssessmentQuestions,
  coerceScorecardCriteria,
  resolveScorecardCriteria,
  toSessionQuestions,
  type AiAssessmentCategory,
  type AiAssessmentCutoff,
  type AiAssessmentMix,
  type AiAssessmentQuestion,
  type AiInterviewPolicy,
  type RequisitionAiAssessmentView,
  type ScorecardCriterion,
} from "@hireops/api-types";
import {
  AI_INTERVIEW_QUESTIONS_FEATURE,
  buildAiInterviewQuestionsPrompt,
  resolveUsedModel,
  validateRubricKeys,
  type PgSqlClient,
} from "./ai-interview-questions";
import { AI_INTERVIEW_LINK_ACTION } from "./ai-interview-session";
import { loadAiInterviewPolicy } from "./policy-parameters";

/** Bump whenever the prompt text or the response schema changes. */
export const REQUISITION_AI_QUESTIONS_PROMPT_VERSION = "aia2-v2";
export const REQUISITION_AI_QUESTIONS_SCHEMA_NAME = "ai_assessment_questions";

/** `.strict()` for the per-round schema's reason: no field for a score or model answer. */
export const requisitionAiQuestionsAiSchema = z
  .object({
    questions: z
      .array(
        z
          .object({
            prompt: z.string().min(1).max(AI_INTERVIEW_QUESTION_PROMPT_MAX),
            rubricKey: z.string().min(1).max(64),
            category: aiAssessmentCategorySchema,
          })
          .strict(),
      )
      .min(AI_INTERVIEW_QUESTION_COUNT_MIN)
      .max(AI_INTERVIEW_QUESTION_COUNT_MAX),
  })
  .strict();
type AiResponse = z.infer<typeof requisitionAiQuestionsAiSchema>;

/**
 * Hold a draft to the mix that was asked for. Models overshoot (asked for 6,
 * one wrote 8 to cover more criteria), so extras in a category are dropped,
 * keeping the first ones in order. Null when a category came back short:
 * there is nothing honest to fill the gap with.
 */
export function fitQuestionsToMix<T extends { category: AiAssessmentCategory }>(
  questions: readonly T[],
  mix: AiAssessmentMix,
): T[] | null {
  const left = { ...mix };
  const kept = questions.filter((q) => left[q.category]-- > 0);
  return kept.length === aiAssessmentMixTotal(mix) ? kept : null;
}

interface SetupRow {
  jd_version_id: string;
  jd_text: string | null;
  position_title: string;
  round_number: number | null;
  round_name: string | null;
  scorecard_template: string | null;
  competency_focus: unknown;
  status: string | null;
  mix: unknown;
  questions: unknown;
  cutoff_ai_score: number | null;
  cutoff_must_have_pct: number | null;
  time_limit_minutes: number | null;
  approved_by_name: string | null;
  approved_at: Date | string | null;
  updated_at: Date | string | null;
}

const iso = (v: Date | string | null): string | null =>
  v === null ? null : new Date(v).toISOString();

/** The requisition, its AI round (the first one in the plan) and its setup row. */
async function loadSetup(
  sql: PgSqlClient,
  tenantId: string,
  requisitionId: string,
): Promise<SetupRow> {
  const [row] = await sql<SetupRow[]>`
    SELECT r.jd_version_id, jv.jd_text, p.title AS position_title,
           pl.round_number, pl.round_name, pl.scorecard_template, pl.competency_focus,
           a.status, a.mix, a.questions, a.cutoff_ai_score, a.cutoff_must_have_pct,
           a.time_limit_minutes,
           COALESCE(u.display_name, NULLIF(split_part(au.email, '@', 1), '')) AS approved_by_name,
           a.approved_at, a.updated_at
    FROM public.requisitions r
    JOIN public.jd_versions jv ON jv.tenant_id = r.tenant_id AND jv.id = r.jd_version_id
    JOIN public.positions p ON p.tenant_id = r.tenant_id AND p.id = r.position_id
    LEFT JOIN LATERAL (
      SELECT round_number, round_name, scorecard_template, competency_focus
      FROM public.interview_plans
      WHERE tenant_id = r.tenant_id AND requisition_id = r.id AND mode = 'ai_async'
      ORDER BY round_number
      LIMIT 1
    ) pl ON true
    LEFT JOIN public.requisition_ai_assessments a
      ON a.tenant_id = r.tenant_id AND a.requisition_id = r.id
    LEFT JOIN public.tenant_user_memberships m
      ON m.tenant_id = a.tenant_id AND m.id = a.approved_by_membership_id
    LEFT JOIN public.users u ON u.id = m.user_id
    LEFT JOIN auth.users au ON au.id = m.user_id
    WHERE r.tenant_id = ${tenantId} AND r.id = ${requisitionId}
    LIMIT 1
  `;
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Requisition not found" });
  return row;
}

/** What doScheduleRound will snapshot onto the interview for this round. */
async function loadRubric(
  sql: PgSqlClient,
  tenantId: string,
  template: string,
): Promise<ScorecardCriterion[]> {
  const custom = await sql<{ scorecard_key: string; criteria: unknown }[]>`
    SELECT scorecard_key, criteria FROM public.tenant_scorecard_template
    WHERE tenant_id = ${tenantId}
  `;
  const byKey = new Map<string, readonly ScorecardCriterion[]>();
  for (const c of custom) {
    const criteria = coerceScorecardCriteria(c.criteria);
    if (criteria.length > 0) byKey.set(c.scorecard_key, criteria);
  }
  return [...resolveScorecardCriteria(template, byKey)];
}

function defaultCutoff(policy: AiInterviewPolicy): AiAssessmentCutoff {
  return { aiScore: policy.cutoffAiScore || null, mustHavePct: policy.cutoffMustHavePct || null };
}

function defaultMix(policy: AiInterviewPolicy): AiAssessmentMix {
  return {
    technical: policy.mixTechnical,
    communication: policy.mixCommunication,
    aptitude: policy.mixAptitude,
  };
}

function requireRound(row: SetupRow): { template: string; name: string } {
  if (row.round_number === null) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "This requisition has no AI assessment round. Add one under Interview rounds, with the mode set to AI assessment.",
    });
  }
  return { template: row.scorecard_template ?? "general", name: row.round_name ?? "AI assessment" };
}

function badRubricKeys(keys: string[], rubric: ScorecardCriterion[]): TRPCError {
  return new TRPCError({
    code: "BAD_REQUEST",
    message: `Some questions are linked to a scorecard criterion this round doesn't have (${keys.join(", ")}). Choose one of: ${rubric.map((c) => c.label).join(", ")}.`,
  });
}

const changedSinceLoaded = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "Someone else changed these questions. Reload the page to see the latest version.",
  });

export async function getRequisitionAssessment(
  sql: PgSqlClient,
  input: { tenantId: string; requisitionId: string },
): Promise<RequisitionAiAssessmentView> {
  const row = await loadSetup(sql, input.tenantId, input.requisitionId);
  const [policy, aiSettings, rubric] = await Promise.all([
    loadAiInterviewPolicy(input.tenantId),
    resolveTenantAiSettingsDb(input.tenantId),
    loadRubric(sql, input.tenantId, row.scorecard_template ?? "general"),
  ]);
  const questions = coerceAiAssessmentQuestions(row.questions);
  const keys = new Set(rubric.map((c) => c.key));
  const mix = aiAssessmentMixSchema.safeParse(row.mix);
  const cutoff: AiAssessmentCutoff =
    row.status === null
      ? defaultCutoff(policy)
      : { aiScore: row.cutoff_ai_score, mustHavePct: row.cutoff_must_have_pct };
  return {
    requisitionId: input.requisitionId,
    round:
      row.round_number === null
        ? null
        : { roundNumber: row.round_number, roundName: row.round_name ?? "AI assessment" },
    status: row.status === null ? "none" : row.status === "approved" ? "approved" : "draft",
    mix: mix.success ? mix.data : defaultMix(policy),
    questions,
    rubric: rubric.map((c) => ({ key: c.key, label: c.label })),
    staleQuestionKeys: questions.filter((q) => !keys.has(q.rubricKey)).map((q) => q.key),
    // A hidden score is not offered as a cut-off either.
    cutoff: aiSettings.screeningScoreVisible ? cutoff : { ...cutoff, aiScore: null },
    timeLimitMinutes: row.time_limit_minutes ?? AI_ASSESSMENT_TIME_LIMIT_DEFAULT_MINUTES,
    approvedByName: row.approved_by_name,
    approvedAt: iso(row.approved_at),
    updatedAt: iso(row.updated_at),
    questionsEnabled: aiSettings.ai_interview_questions.enabled,
    questionCountMin: policy.questionCountMin,
    questionCountMax: policy.questionCountMax,
    defaultExpiryDays: policy.linkExpiryDays,
  };
}

/** Draft (or redraft) the set with AI. Replaces the questions and clears approval. */
export async function generateRequisitionQuestions(
  sql: PgSqlClient,
  input: {
    tenantId: string;
    requisitionId: string;
    mix: AiAssessmentMix;
    actorMembershipId: string | null;
    requestId: string | null;
  },
): Promise<RequisitionAiAssessmentView> {
  const row = await loadSetup(sql, input.tenantId, input.requisitionId);
  const round = requireRound(row);
  const policy = await loadAiInterviewPolicy(input.tenantId);
  const total = aiAssessmentMixTotal(input.mix);
  if (total < policy.questionCountMin || total > policy.questionCountMax) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `The mix adds up to ${total} questions. Choose between ${policy.questionCountMin} and ${policy.questionCountMax}.`,
    });
  }
  const settings = (await resolveTenantAiSettingsDb(input.tenantId)).ai_interview_questions;
  if (!settings.enabled) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "AI interview questions are switched off. An admin can turn them on in Admin → AI settings, or you can write the questions yourself.",
    });
  }

  const rubric = await loadRubric(sql, input.tenantId, round.template);
  const skills = await sql<{ skill_name: string; is_required: boolean }[]>`
    SELECT skill_name, is_required FROM public.jd_skills
    WHERE tenant_id = ${input.tenantId} AND jd_version_id = ${row.jd_version_id}
    ORDER BY is_required DESC, skill_name
  `;
  // Text and type only: the pass mark is withheld (ai-interview-questions.ts).
  const knockouts = await sql<{ question_text: string; type: string }[]>`
    SELECT question_text, type::text AS type FROM public.requisition_knockouts
    WHERE tenant_id = ${input.tenantId} AND requisition_id = ${input.requisitionId}
    ORDER BY order_index, question_text
  `;
  const { system, user } = buildAiInterviewQuestionsPrompt({
    roleTitle: row.position_title,
    roundName: round.name,
    competencyFocus: Array.isArray(row.competency_focus)
      ? row.competency_focus.filter((v): v is string => typeof v === "string" && v.trim() !== "")
      : [],
    rubric,
    jdText: row.jd_text,
    skills: skills.map((s) => ({ skillName: s.skill_name, isRequired: s.is_required })),
    knockouts: knockouts.map((k) => ({ questionText: k.question_text, type: k.type })),
    questionCount: total,
    mix: input.mix,
  });
  const client = await getAIClient(input.tenantId);
  const raw = await client.completeStructured<AiResponse>({
    prompt: user,
    system,
    model: settings.model,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
    schema: z.toJSONSchema(requisitionAiQuestionsAiSchema, { target: "draft-2020-12" }),
    schemaName: REQUISITION_AI_QUESTIONS_SCHEMA_NAME,
    feature: AI_INTERVIEW_QUESTIONS_FEATURE,
    requestId: input.requestId,
    actorMembershipId: input.actorMembershipId,
  });
  const drafted = fitQuestionsToMix(requisitionAiQuestionsAiSchema.parse(raw).questions, input.mix);
  if (!drafted) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The drafted questions didn't match the mix you asked for, so nothing was saved. Please try again.",
    });
  }
  const offenders = validateRubricKeys(drafted, rubric);
  if (offenders.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The drafted questions didn't match this round's scorecard, so nothing was saved. Please try again.",
    });
  }
  const questions: AiAssessmentQuestion[] = drafted.map((q, i) => ({
    key: `q${i + 1}`,
    ...q,
  }));
  const model = await resolveUsedModel(sql, input.tenantId, input.requestId, settings.model);
  const cutoff = defaultCutoff(policy);

  // Edited while the model was running: keep the person's version.
  const loadedAt = iso(row.updated_at);
  const [written] = await sql<{ id: string }[]>`
    INSERT INTO public.requisition_ai_assessments AS a
      (tenant_id, requisition_id, mix, questions, cutoff_ai_score, cutoff_must_have_pct,
       model, prompt_version)
    VALUES (${input.tenantId}, ${input.requisitionId}, ${JSON.stringify(input.mix)}::jsonb,
            ${JSON.stringify(questions)}::jsonb, ${cutoff.aiScore}, ${cutoff.mustHavePct},
            ${model}, ${REQUISITION_AI_QUESTIONS_PROMPT_VERSION})
    ON CONFLICT (tenant_id, requisition_id) DO UPDATE
      SET status = 'draft', mix = EXCLUDED.mix, questions = EXCLUDED.questions,
          approved_by_membership_id = NULL, approved_at = NULL,
          model = EXCLUDED.model, prompt_version = EXCLUDED.prompt_version, updated_at = now()
      WHERE date_trunc('milliseconds', a.updated_at) = ${loadedAt}::timestamptz
    RETURNING id
  `;
  if (!written) throw changedSinceLoaded();
  return getRequisitionAssessment(sql, input);
}

/** Save a person's edits. Always back to draft: approval covers exact wording. */
export async function saveRequisitionQuestions(
  sql: PgSqlClient,
  input: {
    tenantId: string;
    requisitionId: string;
    updatedAt: string | null;
    questions: Omit<AiAssessmentQuestion, "key">[];
  },
): Promise<RequisitionAiAssessmentView> {
  const row = await loadSetup(sql, input.tenantId, input.requisitionId);
  const round = requireRound(row);
  const rubric = await loadRubric(sql, input.tenantId, round.template);
  const offenders = validateRubricKeys(input.questions, rubric);
  if (offenders.length > 0) throw badRubricKeys(offenders, rubric);

  const questions: AiAssessmentQuestion[] = input.questions.map((q, i) => ({
    key: `q${i + 1}`,
    prompt: q.prompt,
    rubricKey: q.rubricKey,
    category: q.category,
  }));
  const mix: AiAssessmentMix = { technical: 0, communication: 0, aptitude: 0 };
  for (const q of questions) mix[q.category] += 1;
  const cutoff = defaultCutoff(await loadAiInterviewPolicy(input.tenantId));

  const [written] = await sql<{ id: string }[]>`
    INSERT INTO public.requisition_ai_assessments AS a
      (tenant_id, requisition_id, mix, questions, cutoff_ai_score, cutoff_must_have_pct)
    VALUES (${input.tenantId}, ${input.requisitionId}, ${JSON.stringify(mix)}::jsonb,
            ${JSON.stringify(questions)}::jsonb, ${cutoff.aiScore}, ${cutoff.mustHavePct})
    ON CONFLICT (tenant_id, requisition_id) DO UPDATE
      SET status = 'draft', mix = EXCLUDED.mix, questions = EXCLUDED.questions,
          approved_by_membership_id = NULL, approved_at = NULL, updated_at = now()
      WHERE date_trunc('milliseconds', a.updated_at) = ${input.updatedAt}::timestamptz
    RETURNING id
  `;
  if (!written) throw changedSinceLoaded();
  return getRequisitionAssessment(sql, input);
}

/** The human gate, once per requisition. Refused if the set moved since it was read. */
export async function approveRequisitionQuestions(
  sql: PgSqlClient,
  input: {
    tenantId: string;
    requisitionId: string;
    updatedAt: string;
    approvedByMembershipId: string;
  },
): Promise<RequisitionAiAssessmentView> {
  const row = await loadSetup(sql, input.tenantId, input.requisitionId);
  const round = requireRound(row);
  const questions = coerceAiAssessmentQuestions(row.questions);
  const policy = await loadAiInterviewPolicy(input.tenantId);
  if (questions.length < policy.questionCountMin || questions.length > policy.questionCountMax) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `There are ${questions.length} questions. An assessment needs between ${policy.questionCountMin} and ${policy.questionCountMax}.`,
    });
  }
  const rubric = await loadRubric(sql, input.tenantId, round.template);
  const offenders = validateRubricKeys(questions, rubric);
  if (offenders.length > 0) throw badRubricKeys(offenders, rubric);

  const [updated] = await sql<{ id: string }[]>`
    UPDATE public.requisition_ai_assessments
    SET status = 'approved', approved_by_membership_id = ${input.approvedByMembershipId},
        approved_at = now(), updated_at = now()
    WHERE tenant_id = ${input.tenantId} AND requisition_id = ${input.requisitionId}
      AND status = 'draft'
      AND date_trunc('milliseconds', updated_at) = ${input.updatedAt}::timestamptz
    RETURNING id
  `;
  if (!updated) throw changedSinceLoaded();
  return getRequisitionAssessment(sql, input);
}

/**
 * AIA-TIMER-1 — set how long a candidate has once they start. Only affects
 * assessments sent afterwards (each session keeps its own copy), and does NOT
 * touch the approval: the limit is not part of what was approved.
 *
 * Deliberately leaves `updated_at` alone. That column is the concurrency
 * token for the QUESTIONS (save / approve), and a time-limit change must not
 * make a colleague's in-flight approval fail as "someone else changed these
 * questions". The audit trigger still records the change.
 */
export async function setRequisitionTimeLimit(
  sql: PgSqlClient,
  input: { tenantId: string; requisitionId: string; timeLimitMinutes: number },
): Promise<RequisitionAiAssessmentView> {
  const [updated] = await sql<{ id: string }[]>`
    UPDATE public.requisition_ai_assessments
    SET time_limit_minutes = ${input.timeLimitMinutes}
    WHERE tenant_id = ${input.tenantId} AND requisition_id = ${input.requisitionId}
    RETURNING id
  `;
  if (!updated) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Set up the assessment questions first, then choose the time limit.",
    });
  }
  return getRequisitionAssessment(sql, input);
}

/**
 * Give a newly scheduled AI round the requisition's approved questions, so
 * nobody has to approve the same set again per candidate. The approval carried
 * over is the real one: who approved the set, and when.
 *
 * Returns false (round left without questions) when there is no approved set
 * or the round's scorecard has changed since: the recruiter can then still
 * prepare questions for this one candidate.
 */
export async function attachApprovedQuestions(
  db: TenantBoundDb,
  input: {
    tenantId: string;
    requisitionId: string;
    interviewId: string;
    rubric: readonly ScorecardCriterion[];
  },
): Promise<boolean> {
  const [set] = await db
    .select()
    .from(requisitionAiAssessments)
    .where(
      and(
        eq(requisitionAiAssessments.tenantId, input.tenantId),
        eq(requisitionAiAssessments.requisitionId, input.requisitionId),
        eq(requisitionAiAssessments.status, "approved"),
      ),
    )
    .limit(1);
  const questions = coerceAiAssessmentQuestions(set?.questions);
  if (!set || questions.length === 0) return false;
  if (validateRubricKeys(questions, [...input.rubric]).length > 0) return false;

  await db.insert(aiInterviewSessions).values({
    tenantId: input.tenantId,
    interviewId: input.interviewId,
    status: "approved",
    questions: toSessionQuestions(questions),
    questionsFrozenAt: new Date(),
    approvedByMembershipId: set.approvedByMembershipId,
    approvedAt: set.approvedAt,
    model: set.model,
    promptVersion: set.promptVersion,
    // AIA-TIMER-1 — the limit is frozen onto the session here, with the
    // questions; a later change on the requisition does not reach it.
    timeLimitMinutes: set.timeLimitMinutes,
  });
  return true;
}

/**
 * `approved → issued` inside the caller's transaction, for a round scheduled
 * in that same transaction. The single-candidate path is `issueSession`.
 */
export async function issueAttachedSession(
  db: TenantBoundDb,
  input: { tenantId: string; interviewId: string; expiresInDays: number; portalBaseUrl: string },
): Promise<{ assessmentUrl: string; expiresAt: string }> {
  const mine = and(
    eq(aiInterviewSessions.tenantId, input.tenantId),
    eq(aiInterviewSessions.interviewId, input.interviewId),
    eq(aiInterviewSessions.status, "approved"),
  );
  const [session] = await db
    .select({ id: aiInterviewSessions.id })
    .from(aiInterviewSessions)
    .where(mine)
    .limit(1);
  if (!session) throw new Error("issueAttachedSession: no approved session on this interview");

  const expiresAt = new Date(Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000);
  const token = signLink({ action: AI_INTERVIEW_LINK_ACTION, subjectId: session.id, expiresAt });
  await db
    .update(aiInterviewSessions)
    .set({ status: "issued", linkTokenHash: hashToken(token), expiresAt, updatedAt: new Date() })
    .where(mine);
  // Sending the round is the request to record it (see issueSession).
  await db
    .update(interviews)
    .set({ recordingRequested: true, updatedAt: new Date() })
    .where(and(eq(interviews.tenantId, input.tenantId), eq(interviews.id, input.interviewId)));
  return {
    assessmentUrl: `${input.portalBaseUrl.replace(/\/+$/, "")}/interviews/ai/${token}`,
    expiresAt: expiresAt.toISOString(),
  };
}
