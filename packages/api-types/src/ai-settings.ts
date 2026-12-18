/**
 * Per-tenant AI settings (CONF-01).
 *
 * A versioned `aiSettings` block that lives inside `tenants.settings` jsonb
 * (a sibling key to the existing `ai_provider` + cosmetic config — never
 * clobber those). Every control here is consumed by the real ai-client call
 * path: `ai_scoring` (worker score drain), `jd_generation` (REQ-02 wizard),
 * and `agent_drafts` (agent draft_message executor). No facade toggles.
 *
 * Canonical schema lives here (pure zod, no runtime deps) so both the tRPC
 * surface (`apps/api`) and the resolver (`@hireops/ai-client`) validate
 * against one definition. The resolver reads `tenants.settings.aiSettings`
 * and merges these defaults; the admin mutation writes a full block back.
 *
 * Defaults are chosen to reproduce today's hardcoded behaviour exactly:
 *   - model `claude-sonnet-4-6` — the ai-client's `DEFAULT_MODEL`.
 *   - maxTokens 4096 — the ai-client's `DEFAULT_MAX_TOKENS`.
 *   - temperature 1 — the ai-client sends no temperature today, so the
 *     provider default (Anthropic = 1.0) is what actually runs; 1 is the
 *     faithful reproduction.
 *   - every feature `enabled`, `piiMasking` off — a tenant that never opens
 *     this surface behaves precisely as it did before CONF-01.
 *
 * Model allowlist is deliberately Anthropic-only: the incumbent Sonnet the
 * ai-client runs today plus one cheaper Haiku-class option. We do NOT offer
 * OpenAI models here even though an OpenAI client exists — provider choice is
 * a separate concern (`tenants.settings.ai_provider`), and offering models we
 * can't attribute cost for would make this surface lie.
 */

import { z } from "zod";

/** Bumped only when the block's SHAPE changes in a breaking way. */
export const AI_SETTINGS_VERSION = 1 as const;

/**
 * The models an admin may pick per feature. The incumbent Sonnet (what the
 * ai-client's `DEFAULT_MODEL` is today) + one cheaper Haiku-class option.
 * Both carry a pricing row in `@hireops/ai-client`'s pricing table, so cost
 * attribution stays honest whichever is chosen.
 */
export const AI_MODEL_ALLOWLIST = ["claude-sonnet-4-6", "claude-haiku-4-5"] as const;
export const aiModelSchema = z.enum(AI_MODEL_ALLOWLIST);
export type AiModel = z.infer<typeof aiModelSchema>;

export const AI_DEFAULT_MODEL: AiModel = "claude-sonnet-4-6";
export const AI_DEFAULT_TEMPERATURE = 1;
export const AI_DEFAULT_MAX_TOKENS = 4096;
export const AI_MAX_TOKENS_MIN = 256;
export const AI_MAX_TOKENS_MAX = 8192;

/**
 * Per-feature config. Every field carries a default so a partially-written
 * stored block (e.g. `{ enabled: false }`) merges up to a complete config
 * when parsed.
 */
export const aiFeatureSettingsSchema = z.object({
  enabled: z.boolean().default(true),
  model: aiModelSchema.default(AI_DEFAULT_MODEL),
  temperature: z.number().min(0).max(1).default(AI_DEFAULT_TEMPERATURE),
  maxTokens: z
    .number()
    .int()
    .min(AI_MAX_TOKENS_MIN)
    .max(AI_MAX_TOKENS_MAX)
    .default(AI_DEFAULT_MAX_TOKENS),
});
export type AiFeatureSettings = z.infer<typeof aiFeatureSettingsSchema>;

/**
 * A COMPLETE default object — used as the `.default()` for each feature key.
 * Zod's `.default()` returns its argument as-is when the field is absent
 * (it does not re-run the object schema), so the default must be fully
 * formed rather than `{}`. A factory avoids a shared mutable reference.
 */
function featureDefault(): AiFeatureSettings {
  return {
    enabled: true,
    model: AI_DEFAULT_MODEL,
    temperature: AI_DEFAULT_TEMPERATURE,
    maxTokens: AI_DEFAULT_MAX_TOKENS,
  };
}

/** The real consumers this surface governs (jd_bias_review added in CONF-02,
 * req_feasibility in HRHEAD-02, comp_recommendation in HROPS-02,
 * feedback_summary in PANEL-01, interview_prep in PANEL-02, req_revision in
 * RO-01, iris_assistant in IRIS — one key governs BOTH Iris AI calls
 * (iris_intent + iris_message_draft), interview_notes in the notetaker
 * phase (N1), ai_interview_questions in N4.2, ai_interview_evidence in N4.4 /
 * AI-INT-2, ask_data in ASK-DATA, report_insights in PC-20, sourcing_spec in
 * SRC-A1). */
export const AI_FEATURE_KEYS = [
  "ai_scoring",
  "jd_generation",
  "agent_drafts",
  "jd_bias_review",
  "req_feasibility",
  "comp_recommendation",
  "feedback_summary",
  "interview_prep",
  "req_revision",
  "recruiter_brief",
  "iris_assistant",
  "interview_notes",
  "ai_interview_questions",
  "ai_interview_evidence",
  "ask_data",
  "engagement_reply_signals",
  "welcome_guide",
  "report_insights",
  "sourcing_spec",
] as const;
export type AiFeatureKey = (typeof AI_FEATURE_KEYS)[number];

/** Human-legible labels + honest copy for the admin UI. */
export const AI_FEATURE_META: Record<
  AiFeatureKey,
  { label: string; usageFeatures: string[]; description: string }
> = {
  ai_scoring: {
    label: "Candidate scoring",
    usageFeatures: ["ai_scoring"],
    description:
      "Scores each applicant against the requisition. Disabling leaves new applicants unscored (the score drain skips them cleanly — no retries, no error).",
  },
  jd_generation: {
    label: "JD generation",
    usageFeatures: ["jd_generation"],
    description:
      "Drafts a job description in the requisition wizard. Disabling makes the wizard's Generate step return a clear 'disabled' message instead of calling the model.",
  },
  agent_drafts: {
    label: "Agent message drafts",
    usageFeatures: ["agent_draft_message"],
    description:
      "Drafts candidate follow-up messages for the approval queue. Disabling makes agent draft runs stop with a clear error rather than calling the model.",
  },
  jd_bias_review: {
    label: "JD bias review (AI-assisted)",
    usageFeatures: ["jd_bias_review"],
    description:
      "An optional, advisory inclusive-language review of a draft JD, run on demand from the wizard. Never blocks a submission — it only adds observations. Disabling hides the 'Review with AI' button and refuses the call.",
  },
  req_feasibility: {
    label: "Requisition feasibility assessment",
    usageFeatures: ["req_feasibility"],
    description:
      "Assesses a requisition's fillability against the tenant's curated market benchmarks — skills fit, experience-vs-comp fit, difficulty, and a salary-adjustment recommendation. Runs only on an explicit 'Generate/Refresh' click on the Feasibility page. Disabling makes that button refuse with a clear message instead of calling the model.",
  },
  comp_recommendation: {
    label: "Compensation rationale",
    usageFeatures: ["comp_recommendation"],
    description:
      "Writes a short prose rationale around the deterministic comp verdict on the Comp & offer desk — grounded ONLY in the candidate's expected salary, the role's comp band, and the curated benchmarks (never invented market claims). The verdict itself is always rule-computed and unaffected. Runs only on an explicit 'Generate rationale' click. Disabling makes that button refuse with a clear message instead of calling the model.",
  },
  feedback_summary: {
    label: "Scorecard note summary",
    usageFeatures: ["feedback_summary"],
    description:
      "Tidies a panellist's OWN draft scorecard text (strengths / concerns / notes) into clearer prose, on demand from the scorecard form. It only ever rewrites the interviewer's own words back into the editable fields — it never scores, never submits, and never invents claims about the candidate. Disabling hides the 'Summarise my notes' button and refuses the call.",
  },
  interview_prep: {
    label: "Interview prep (panel brief)",
    usageFeatures: ["interview_prep"],
    description:
      "Suggests areas to probe and probing questions on a panellist's candidate brief — grounded ONLY in the JD + skills, the parsed resume, prior-round recommendations + qualitative notes (never scores), and the round objective. Never infers demographic attributes or sentiment. Runs only on an explicit 'Generate prep' click on the brief. Disabling makes that button refuse with a clear message instead of calling the model.",
  },
  req_revision: {
    label: "Requisition revision suggestions",
    usageFeatures: ["req_revision"],
    description:
      "For a REJECTED requisition, drafts 3–5 concrete revision suggestions grounded ONLY in the rejection reason, the requisition's own fields (budget, skills, level, location), and the tenant's curated market benchmarks — never invented market claims or any demographic reference. Nothing auto-applies: the requirement owner reviews the suggestions and resubmits through the normal edit path. Runs only on an explicit 'Generate suggestions' click. Disabling makes that button refuse with a clear message instead of calling the model.",
  },
  recruiter_brief: {
    label: "Recruiter AI brief",
    usageFeatures: ["recruiter_brief"],
    description:
      "On the recruiter's candidate brief, drafts three grounded aids on demand — top 3 strengths + 2 risks vs the JD, a ~10-minute structured phone-screen script, and a DRAFT notice-period / availability confirmation message. Grounded ONLY in the JD + skills, the deterministic resume-vs-JD skills match, the parsed resume, and the application's own data — never invented facts, demographic inference, or sentiment claims. The availability draft is a DRAFT ONLY: it is never auto-sent; the recruiter reviews and sends it through the normal approval path. The deterministic skills-match and missing-info parts of the brief are unaffected. Runs only on an explicit 'Generate' click per aid. Disabling makes those buttons refuse with a clear message instead of calling the model.",
  },
  iris_assistant: {
    label: "Iris assistant (AI drafting)",
    usageFeatures: ["iris_intent", "iris_message_draft"],
    description:
      "Iris uses AI in two places — turning a natural-language request into a drafted action, and drafting a candidate message from your intent. Both are DRAFTS you review and confirm; Iris never sends or executes on its own. Disabling makes Iris fall back to the menu (no natural-language) and to a plain templated message draft — the model is not called. The menu actions themselves are unaffected.",
  },
  interview_notes: {
    label: "Interview notes (from recording)",
    usageFeatures: ["interview_notes"],
    description:
      "Summarises an interview's transcript into notes for the panel — a short summary, key points, topics covered, questions asked and suggested follow-ups. It runs ONLY where the candidate has granted recording consent for that round (withdrawable at any time) and the recruiter has explicitly asked for it; both are required. Grounded only in what was actually said — it never scores, never rates, and never produces or pre-fills a hire/no-hire recommendation. Disabling stops notes being generated: recordings and transcripts still process, they simply carry no AI summary, and existing notes are untouched.",
  },
  ai_interview_questions: {
    label: "AI interview questions (async first round)",
    usageFeatures: ["ai_interview_questions"],
    description:
      "Drafts the fixed question set for an asynchronous AI first round. Grounded ONLY in the requisition's JD text and skills, its knockout requirements, the round's competency focus, and the round's own scorecard rubric — every question names the rubric criterion it probes, and a set naming a criterion the round does not have is discarded rather than saved. The questions are a DRAFT: nothing is sent to a candidate until a named recruiter approves the set, at which point it freezes. It never scores, never rates, and never writes an 'ideal answer' — questions probe, humans judge. Disabling makes the Generate button refuse with a clear message instead of calling the model; question sets already approved are untouched and still usable.",
  },
  ai_interview_evidence: {
    label: "AI interview evidence report",
    usageFeatures: ["ai_interview_evidence"],
    description:
      "After a candidate submits an asynchronous AI round, organises what they actually said against the round's own rubric: whether each answer addresses its question, which rubric criteria it covers, verbatim quotes from the answer, and whether each knockout requirement was confirmed, contradicted or not mentioned. EVIDENCE ONLY — it never scores, rates, ranks, passes or fails anyone and never recommends whether to advance; a human reviews the evidence and decides. It reads only the content of the words (never voice, tone, accent, confidence, fluency, personality or any demographic attribute), and every quote is checked against the candidate's answer and dropped if it is not verbatim. Disabling stops evidence being generated for newly submitted rounds (they are marked skipped, with no model call); transcripts and existing evidence are untouched.",
  },
  ask_data: {
    label: "Ask your data (question interpretation)",
    usageFeatures: ["ask_data"],
    description:
      "On the Ask your data page, maps a typed question to ONE question from a fixed catalog of supported analytics questions, plus its filters (period, business unit, requisition). The AI never writes a query and never produces a number — every figure is calculated by HireOps from your live data, and the interpretation is shown so it can be corrected. Exact matches to a suggested question, chip clicks and filter edits never call the model. Disabling makes typed questions point to the suggested questions instead; the suggested questions keep working.",
  },
  engagement_reply_signals: {
    label: "Pre-joining reply signals",
    usageFeatures: ["engagement_reply_signals"],
    description:
      "When a candidate who has accepted an offer replies to a pre-joining engagement email, looks for a fixed list of things they may have SAID — another offer, a counter-offer, a joining-date change, doubt about joining, a notice-period problem, or that they are withdrawing — each backed by a verbatim quote from their reply (quotes not found word-for-word in the reply are dropped). It never produces a flight-risk score, probability or rating, and never infers anything about the person (personality, sentiment, tone or any demographic attribute). Each signal alerts the recruiter, who reads the reply and decides. Disabling stores replies without looking for signals; pulse answers still raise their own signals.",
  },
  welcome_guide: {
    label: "Pre-joining welcome guide",
    usageFeatures: ["welcome_guide"],
    description:
      "On Admin → Welcome content, turns the source material you write for a business unit (overview, leaders, culture, first week) into a warm, structured welcome guide for new hires. It may only use what you wrote: it is told not to invent names, facts or numbers, and anything it adds anyway — a person not in your leader list, a sentence naming something or giving a number that is not in your source — is removed before you see the draft (and listed so you can check). Nothing reaches a candidate until a person reviews, edits and publishes it. Disabling stops generation; already-published guides stay visible to candidates.",
  },
  report_insights: {
    label: "Report insights (written summaries)",
    usageFeatures: ["report_insights"],
    description:
      "Writes 2–4 short plain-English sentences at the top of each report section, explaining what the figures show. The AI sees ONLY the handful of figures the report already calculated (counts, medians, rates and their changes) — never individual records, candidates or people's names — and every number in a sentence is checked against those figures: a sentence carrying any number that is not one of them is dropped before it is shown. Results are cached for 15 minutes per report and filter set. Disabling hides the written insights; the reports and their numbers are unaffected.",
  },
  sourcing_spec: {
    label: "Sourcing search drafts",
    usageFeatures: ["sourcing_spec"],
    description:
      "On a requisition's Source candidates card, drafts a search spec from the role title, the JD text and skills, and the location: other titles for the role, must-have skills with the other names they go by, experience, locations and companies to target or skip. HireOps turns the spec into search strings a recruiter pastes into their own Naukri Resdex or LinkedIn Recruiter account; it never signs in to either site and never contacts anyone. It is told never to use a term about age, gender, marital status, religion, caste, nationality, disability or pregnancy, and a spec containing one is refused rather than saved. Runs only on an explicit 'Draft a search with AI' click. Disabling makes that button refuse with a clear message; recruiters can still write the search themselves, and saved searches are untouched.",
  },
};

/** CFG-LITE / BUG-11 — platform default score cut-offs (inclusive floors). */
export const SCREENING_SCORE_BANDS_DEFAULT = { strong: 90, good: 75, partial: 60 } as const;

export const screeningScoreBandsSchema = z
  .object({
    strong: z.number().int().min(0).max(100).default(SCREENING_SCORE_BANDS_DEFAULT.strong),
    good: z.number().int().min(0).max(100).default(SCREENING_SCORE_BANDS_DEFAULT.good),
    partial: z.number().int().min(0).max(100).default(SCREENING_SCORE_BANDS_DEFAULT.partial),
  })
  .refine((b) => b.partial <= b.good && b.good <= b.strong, {
    message: "Score cut-offs must be ordered: partial ≤ good ≤ strong.",
  });
export type ScreeningScoreBands = z.infer<typeof screeningScoreBandsSchema>;

function defaultScreeningScoreBands(): ScreeningScoreBands {
  return { ...SCREENING_SCORE_BANDS_DEFAULT };
}

/** The score-tier bucket for a real 0–100 score under the given bands. */
export type ScreeningScoreTier = "strong" | "good" | "partial" | "below";
export function screeningScoreTier(score: number, bands: ScreeningScoreBands): ScreeningScoreTier {
  if (score >= bands.strong) return "strong";
  if (score >= bands.good) return "good";
  if (score >= bands.partial) return "partial";
  return "below";
}

export const aiSettingsSchema = z.object({
  version: z.literal(AI_SETTINGS_VERSION).default(AI_SETTINGS_VERSION),
  ai_scoring: aiFeatureSettingsSchema.default(featureDefault),
  jd_generation: aiFeatureSettingsSchema.default(featureDefault),
  agent_drafts: aiFeatureSettingsSchema.default(featureDefault),
  jd_bias_review: aiFeatureSettingsSchema.default(featureDefault),
  req_feasibility: aiFeatureSettingsSchema.default(featureDefault),
  comp_recommendation: aiFeatureSettingsSchema.default(featureDefault),
  feedback_summary: aiFeatureSettingsSchema.default(featureDefault),
  interview_prep: aiFeatureSettingsSchema.default(featureDefault),
  req_revision: aiFeatureSettingsSchema.default(featureDefault),
  recruiter_brief: aiFeatureSettingsSchema.default(featureDefault),
  iris_assistant: aiFeatureSettingsSchema.default(featureDefault),
  interview_notes: aiFeatureSettingsSchema.default(featureDefault),
  ai_interview_questions: aiFeatureSettingsSchema.default(featureDefault),
  ai_interview_evidence: aiFeatureSettingsSchema.default(featureDefault),
  ask_data: aiFeatureSettingsSchema.default(featureDefault),
  engagement_reply_signals: aiFeatureSettingsSchema.default(featureDefault),
  welcome_guide: aiFeatureSettingsSchema.default(featureDefault),
  report_insights: aiFeatureSettingsSchema.default(featureDefault),
  sourcing_spec: aiFeatureSettingsSchema.default(featureDefault),
  /**
   * Global deterministic PII redaction. When on, candidate-derived prompt
   * text going into scoring + agent-draft calls has emails / phone numbers /
   * URLs redacted before it leaves the process. JD generation carries no
   * candidate PII, so it is unaffected.
   */
  piiMasking: z.boolean().default(false),
  /**
   * Whether recruiters see the 0–100 AI screening score and the match tiers
   * built from it (shortlist, triage cards, candidate lists, HR cases, metrics).
   * Off hides every score affordance and stops ranking lists by score: the
   * candidate is judged on the parsed CV and evidence, not a number. Scoring
   * itself is governed by `ai_scoring.enabled`; this only governs display.
   */
  screeningScoreVisible: z.boolean().default(true),
  /**
   * CFG-LITE / BUG-11 — the ONE set of AI screening-score cut-offs every
   * score-tier display reads (recruiter dashboard strong/mismatch counts,
   * insights score distribution, analytics histogram tiers, candidate-list
   * tier chips). Inclusive floors; partial ≤ good ≤ strong. The platform
   * default (90 / 75 / 60) is the historic shortlist tier floors. The
   * shortlist's own `shortlistDefaults.tierCutoffs` stays the shortlist's
   * explicit override (it predates this block); unset, it equals these.
   * A cross-field-invalid stored block resolves to the defaults.
   */
  screeningScoreBands: screeningScoreBandsSchema
    .default(defaultScreeningScoreBands)
    .catch(defaultScreeningScoreBands),
});
export type AiSettings = z.infer<typeof aiSettingsSchema>;

/**
 * The effective settings when a tenant has never written the block. Passing
 * `{}` (not `undefined`) makes the object schema run and fill every field.
 */
export function defaultAiSettings(): AiSettings {
  return aiSettingsSchema.parse({});
}

/**
 * Merge a raw stored `aiSettings` block (partial / unknown / absent) with
 * defaults, returning a complete, validated config. Malformed or
 * future-versioned blocks fall back to defaults rather than throwing — the
 * AI call path must never break because a settings blob went stale.
 */
export function resolveAiSettings(rawBlock: unknown): AiSettings {
  const parsed = aiSettingsSchema.safeParse(rawBlock ?? {});
  return parsed.success ? parsed.data : defaultAiSettings();
}

// ─────────────── getTenantAiSettings / updateTenantAiSettings (CONF-01) ───────────────

export const getTenantAiSettingsInputSchema = z.object({});
export const getTenantAiSettingsOutputSchema = aiSettingsSchema;
export type GetTenantAiSettingsOutput = z.infer<typeof getTenantAiSettingsOutputSchema>;

/** The full block the admin surface writes. Lenient (defaults fill gaps), but
 * an out-of-order score-band set is REJECTED on write (the read path's
 * `.catch` only exists so a stale stored blob never breaks the other keys). */
export const updateTenantAiSettingsInputSchema = aiSettingsSchema.extend({
  screeningScoreBands: screeningScoreBandsSchema.default(defaultScreeningScoreBands),
});
export type UpdateTenantAiSettingsInput = z.infer<typeof updateTenantAiSettingsInputSchema>;
export const updateTenantAiSettingsOutputSchema = z.object({
  ok: z.literal(true),
  settings: aiSettingsSchema,
});
export type UpdateTenantAiSettingsOutput = z.infer<typeof updateTenantAiSettingsOutputSchema>;
