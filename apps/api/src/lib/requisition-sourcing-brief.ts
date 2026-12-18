/**
 * The sourcing brief for one requisition (SRC-A1, migration 0140): a search
 * spec that AI drafts from the JD and a recruiter can edit, from which the
 * Naukri Resdex and LinkedIn Recruiter search strings are derived
 * (api-types requisition-sourcing-brief.ts).
 *
 * The recruiter runs the search under their own job-board seat. Nothing here
 * signs in to a board, calls one, or contacts anyone, so there is no approval
 * gate: the only guard is that a spec selecting on a protected characteristic
 * is refused, whoever wrote it.
 *
 * Reads and writes use the service-role client with an explicit tenant_id on
 * every statement, like requisition-ai-assessment.ts.
 */

import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { getAIClient, resolveTenantAiSettingsDb } from "@hireops/ai-client";
import {
  buildLinkedInSearch,
  buildNaukriSearch,
  coerceSourcingSpec,
  findProtectedTerms,
  sourcingSpecSchema,
  type RequisitionSourcingBriefView,
  type SourcingSpec,
} from "@hireops/api-types";
import type { PgSqlClient } from "./ai-interview-questions";

/** Bump whenever the prompt text or the response schema changes. */
export const SOURCING_SPEC_PROMPT_VERSION = "srca1-v1";
export const SOURCING_SPEC_SCHEMA_NAME = "sourcing_spec";
/** The ai_usage_logs feature label and the AI_FEATURE_KEYS switch. */
export const SOURCING_SPEC_FEATURE = "sourcing_spec";

/** Bounds so the prompt input can't balloon regardless of tenant data. */
const JD_TEXT_CAP = 4000;
const SKILL_CAP = 40;

export interface SourcingSkillContext {
  skillName: string;
  isRequired: boolean;
  minYearsExperience: number | null;
}

export interface BuildSourcingSpecPromptInput {
  roleTitle: string;
  level: string | null;
  jdText: string | null;
  skills: SourcingSkillContext[];
  /** Location names as recorded on the requisition / position, best first. */
  locations: string[];
  /** onsite / hybrid / remote. */
  locationType: string | null;
}

/**
 * The system + user messages for the spec-drafting call. Pure. The caller
 * passes `sourcingSpecSchema` as the structured-output schema.
 */
export function buildSourcingSpecPrompt(input: BuildSourcingSpecPromptInput): {
  system: string;
  user: string;
} {
  const system =
    "You are writing a recruiter's search spec for finding candidates on Naukri Resdex " +
    "and LinkedIn Recruiter. It is a search spec only: you are not writing a job ad, " +
    "not judging anyone and not contacting anyone. " +
    "Work ONLY from the material below. Do not invent requirements, employers, tools or " +
    "facts the job description does not support. " +
    "Use plain job terms that appear on CVs and profiles: job titles, skills, tools, " +
    "certifications, industries and places. For each must-have skill give the other " +
    "names candidates commonly write for it (abbreviations, product names, older names). " +
    "Put the role's own title first in `titles`, then the other titles the same job goes " +
    "by. Use the experience the material states; leave a bound null when it states none. " +
    "Leave company lists empty unless the material names companies. " +
    "NEVER include any term about age, gender, marital or family status, religion, " +
    "caste, nationality, ethnicity or race, disability or health, or pregnancy, and " +
    "never a proxy for one (such as 'young', 'female', 'native speaker'). If a " +
    "requirement can only be expressed that way, leave it out. " +
    "Return a JSON object only, with no prose outside the JSON.";

  const lines: string[] = [
    "Draft the search spec for this role.",
    "",
    "ROLE",
    `- Title: ${input.roleTitle}`,
    `- Level: ${input.level?.trim() || "(not specified)"}`,
    `- Location: ${input.locations.length > 0 ? input.locations.join("; ") : "(not specified)"}`,
    `- Work mode: ${input.locationType ?? "(not specified)"}`,
    "",
    "JOB DESCRIPTION — key skills",
    renderSkills(input.skills),
  ];
  if (input.jdText && input.jdText.trim().length > 0) {
    lines.push("", "JOB DESCRIPTION — text", input.jdText.slice(0, JD_TEXT_CAP));
  }
  lines.push(
    "",
    "Return JSON only matching this shape:",
    "{",
    '  "titles": ["<role title>", "<other title>", ...],            // 1 to 8',
    '  "mustHaveSkills": [{ "name": "<skill>", "synonyms": ["<other name>", ...] }],  // 1 to 12',
    '  "niceToHaveSkills": ["<skill>", ...],                         // up to 12',
    '  "minYears": <whole number or null>,',
    '  "maxYears": <whole number or null>,',
    '  "locations": ["<city>", ...],                                  // up to 8',
    '  "targetCompanies": [],',
    '  "excludedCompanies": [],',
    '  "noticePeriodDaysMax": <whole number of days or null>',
    "}",
  );
  return { system, user: lines.join("\n") };
}

function renderSkills(skills: SourcingSkillContext[]): string {
  if (skills.length === 0) return "  (none specified)";
  return skills
    .slice(0, SKILL_CAP)
    .map((s) => {
      const years = s.minYearsExperience !== null ? `, at least ${s.minYearsExperience} years` : "";
      return `  - ${s.skillName} (${s.isRequired ? "must-have" : "nice-to-have"}${years})`;
    })
    .join("\n");
}

/** Plain-English refusal naming the offending words. */
export function protectedTermsError(terms: string[]): TRPCError {
  const list = terms.map((t) => `"${t}"`).join(", ");
  return new TRPCError({
    code: "BAD_REQUEST",
    message: `This search can't include ${list}. Searches may not pick people by age, gender, marital status, religion, caste, nationality, disability or pregnancy. Remove ${terms.length === 1 ? "it" : "them"} and save again.`,
  });
}

interface BriefRow {
  jd_version_id: string;
  jd_text: string | null;
  position_title: string;
  level: string | null;
  location_type: string | null;
  req_location: string | null;
  pos_location: string | null;
  primary_location: string | null;
  spec: unknown;
  model: string | null;
  updated_at: Date | string | null;
}

const iso = (v: Date | string | null): string | null =>
  v === null ? null : new Date(v).toISOString();

/** The requisition, its role and location, and its brief row if any. */
async function loadBrief(
  sql: PgSqlClient,
  tenantId: string,
  requisitionId: string,
): Promise<BriefRow> {
  const [row] = await sql<BriefRow[]>`
    SELECT r.jd_version_id, jv.jd_text, p.title AS position_title, p.level,
           p.location_type::text AS location_type,
           COALESCE(NULLIF(rl.city, ''), rl.name) AS req_location,
           COALESCE(NULLIF(pl.city, ''), pl.name) AS pos_location,
           p.primary_location,
           b.spec, b.model, b.updated_at
    FROM public.requisitions r
    JOIN public.jd_versions jv ON jv.tenant_id = r.tenant_id AND jv.id = r.jd_version_id
    JOIN public.positions p ON p.tenant_id = r.tenant_id AND p.id = r.position_id
    LEFT JOIN public.locations rl ON rl.tenant_id = r.tenant_id AND rl.id = r.location_id
    LEFT JOIN public.locations pl ON pl.tenant_id = p.tenant_id AND pl.id = p.location_id
    LEFT JOIN public.requisition_sourcing_briefs b
      ON b.tenant_id = r.tenant_id AND b.requisition_id = r.id
    WHERE r.tenant_id = ${tenantId} AND r.id = ${requisitionId}
    LIMIT 1
  `;
  if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Requisition not found" });
  return row;
}

const changedSinceLoaded = () =>
  new TRPCError({
    code: "CONFLICT",
    message: "Someone else changed this search. Reload the page to see the latest version.",
  });

/** Which model answered, read back off the usage log (see resolveUsedModel). */
async function resolveSourcingModel(
  sql: PgSqlClient,
  tenantId: string,
  requestId: string | null,
  requestedModel: string,
): Promise<string> {
  if (!requestId) return requestedModel;
  const [usage] = await sql<{ model: string }[]>`
    SELECT model FROM public.ai_usage_logs
    WHERE tenant_id = ${tenantId}
      AND feature = ${SOURCING_SPEC_FEATURE}
      AND request_id = ${requestId}
      AND succeeded = true
    ORDER BY created_at DESC
    LIMIT 1
  `;
  return usage?.model ?? requestedModel;
}

export async function getSourcingBrief(
  sql: PgSqlClient,
  input: { tenantId: string; requisitionId: string },
): Promise<RequisitionSourcingBriefView> {
  const row = await loadBrief(sql, input.tenantId, input.requisitionId);
  const aiSettings = await resolveTenantAiSettingsDb(input.tenantId);
  const spec = coerceSourcingSpec(row.spec);
  return {
    requisitionId: input.requisitionId,
    status: spec ? "saved" : "none",
    spec,
    naukri: spec ? buildNaukriSearch(spec) : null,
    linkedin: spec ? buildLinkedInSearch(spec) : null,
    // Kept even when the stored spec no longer parses, so a save can replace it.
    updatedAt: iso(row.updated_at),
    draftingEnabled: aiSettings.sourcing_spec.enabled,
    model: spec ? row.model : null,
  };
}

/** Draft (or redraft) the spec with AI. Replaces any saved spec. */
export async function generateSourcingBrief(
  sql: PgSqlClient,
  input: {
    tenantId: string;
    requisitionId: string;
    actorMembershipId: string | null;
    requestId: string | null;
  },
): Promise<RequisitionSourcingBriefView> {
  const row = await loadBrief(sql, input.tenantId, input.requisitionId);
  const settings = (await resolveTenantAiSettingsDb(input.tenantId)).sourcing_spec;
  if (!settings.enabled) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "AI search drafts are switched off. An admin can turn them on in Admin → AI settings, or you can write the search yourself.",
    });
  }

  const skills = await sql<
    { skill_name: string; is_required: boolean; min_years_experience: number | null }[]
  >`
    SELECT skill_name, is_required, min_years_experience FROM public.jd_skills
    WHERE tenant_id = ${input.tenantId} AND jd_version_id = ${row.jd_version_id}
    ORDER BY is_required DESC, skill_name
  `;
  const locations = [row.req_location, row.pos_location, row.primary_location]
    .map((l) => l?.trim() ?? "")
    .filter((l, i, all) => l !== "" && all.indexOf(l) === i);
  const { system, user } = buildSourcingSpecPrompt({
    roleTitle: row.position_title,
    level: row.level,
    jdText: row.jd_text,
    skills: skills.map((s) => ({
      skillName: s.skill_name,
      isRequired: s.is_required,
      minYearsExperience: s.min_years_experience,
    })),
    locations,
    locationType: row.location_type,
  });
  const client = await getAIClient(input.tenantId);
  const raw = await client.completeStructured<SourcingSpec>({
    prompt: user,
    system,
    model: settings.model,
    temperature: settings.temperature,
    maxTokens: settings.maxTokens,
    schema: z.toJSONSchema(sourcingSpecSchema, { target: "draft-2020-12" }),
    schemaName: SOURCING_SPEC_SCHEMA_NAME,
    feature: SOURCING_SPEC_FEATURE,
    requestId: input.requestId,
    actorMembershipId: input.actorMembershipId,
  });
  const parsed = sourcingSpecSchema.safeParse(raw);
  if (!parsed.success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "The drafted search didn't come back in the expected form, so nothing was saved. Please try again.",
    });
  }
  const spec = parsed.data;
  const banned = findProtectedTerms(spec);
  if (banned.length > 0) throw protectedTermsError(banned);
  const model = await resolveSourcingModel(sql, input.tenantId, input.requestId, settings.model);

  // Edited while the model was running: keep the person's version.
  const loadedAt = iso(row.updated_at);
  const [written] = await sql<{ id: string }[]>`
    INSERT INTO public.requisition_sourcing_briefs AS b
      (tenant_id, requisition_id, spec, model, prompt_version)
    VALUES (${input.tenantId}, ${input.requisitionId}, ${JSON.stringify(spec)}::jsonb,
            ${model}, ${SOURCING_SPEC_PROMPT_VERSION})
    ON CONFLICT (tenant_id, requisition_id) DO UPDATE
      SET spec = EXCLUDED.spec, model = EXCLUDED.model,
          prompt_version = EXCLUDED.prompt_version,
          edited_by_membership_id = NULL, updated_at = now()
      WHERE date_trunc('milliseconds', b.updated_at) = ${loadedAt}::timestamptz
    RETURNING id
  `;
  if (!written) throw changedSinceLoaded();
  return getSourcingBrief(sql, input);
}

/** Save a person's spec. The AI provenance of an earlier draft is kept. */
export async function saveSourcingBrief(
  sql: PgSqlClient,
  input: {
    tenantId: string;
    requisitionId: string;
    updatedAt: string | null;
    spec: SourcingSpec;
    editedByMembershipId: string | null;
  },
): Promise<RequisitionSourcingBriefView> {
  const banned = findProtectedTerms(input.spec);
  if (banned.length > 0) throw protectedTermsError(banned);
  // Confirms the requisition exists in this tenant before writing.
  await loadBrief(sql, input.tenantId, input.requisitionId);

  const [written] = await sql<{ id: string }[]>`
    INSERT INTO public.requisition_sourcing_briefs AS b
      (tenant_id, requisition_id, spec, edited_by_membership_id)
    VALUES (${input.tenantId}, ${input.requisitionId}, ${JSON.stringify(input.spec)}::jsonb,
            ${input.editedByMembershipId})
    ON CONFLICT (tenant_id, requisition_id) DO UPDATE
      SET spec = EXCLUDED.spec, edited_by_membership_id = EXCLUDED.edited_by_membership_id,
          updated_at = now()
      WHERE date_trunc('milliseconds', b.updated_at) = ${input.updatedAt}::timestamptz
    RETURNING id
  `;
  if (!written) throw changedSinceLoaded();
  return getSourcingBrief(sql, input);
}
