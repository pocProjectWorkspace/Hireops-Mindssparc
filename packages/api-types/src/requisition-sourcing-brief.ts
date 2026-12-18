/**
 * The sourcing brief for one requisition (SRC-A1): a structured search spec
 * that AI drafts from the JD and a recruiter can edit, plus the pure functions
 * that turn it into ready-to-paste searches for Naukri Resdex and LinkedIn
 * Recruiter.
 *
 * The recruiter runs the search under their OWN job-board seat. HireOps never
 * stores or uses a board login; it writes the search and takes the CVs back in
 * through the normal upload. The strings are derived here, never stored, so a
 * change to the builders reaches every saved brief.
 *
 * Pure: no I/O, imported by both the API and the portal.
 */

import { z } from "zod";

/* ───────────────────────────── the spec ───────────────────────────── */

export const SOURCING_TITLES_MAX = 8;
export const SOURCING_MUST_HAVES_MAX = 12;
export const SOURCING_SYNONYMS_MAX = 6;
export const SOURCING_NICE_TO_HAVES_MAX = 12;
export const SOURCING_LOCATIONS_MAX = 8;
export const SOURCING_COMPANIES_MAX = 15;

const term = (max: number) => z.string().trim().min(1).max(max);
const years = z.number().int().min(0).max(50).nullable();

export const sourcingSkillSchema = z
  .object({
    name: term(60),
    /** Other names recruiters and CVs use for the same skill ("AP", "P2P"). */
    synonyms: z.array(term(60)).max(SOURCING_SYNONYMS_MAX),
  })
  .strict();
export type SourcingSkill = z.infer<typeof sourcingSkillSchema>;

/**
 * `.strict()` at both levels: the model's response is parsed with this same
 * schema, and a field the product has no place for fails the parse.
 */
export const sourcingSpecSchema = z
  .object({
    /** The role title first, then the other titles the same job goes by. */
    titles: z
      .array(term(80))
      .min(1, "Add at least one job title.")
      .max(SOURCING_TITLES_MAX, `Use at most ${SOURCING_TITLES_MAX} job titles.`),
    mustHaveSkills: z
      .array(sourcingSkillSchema)
      .min(1, "Add at least one must-have skill.")
      .max(SOURCING_MUST_HAVES_MAX, `Use at most ${SOURCING_MUST_HAVES_MAX} must-have skills.`),
    niceToHaveSkills: z.array(term(60)).max(SOURCING_NICE_TO_HAVES_MAX),
    /** Total years of experience; null = no limit. */
    minYears: years,
    maxYears: years,
    locations: z.array(term(80)).max(SOURCING_LOCATIONS_MAX),
    targetCompanies: z.array(term(100)).max(SOURCING_COMPANIES_MAX),
    excludedCompanies: z.array(term(100)).max(SOURCING_COMPANIES_MAX),
    /** Longest notice period worth contacting; null = any. */
    noticePeriodDaysMax: z.number().int().min(0).max(365).nullable(),
  })
  .strict()
  .refine((s) => s.minYears === null || s.maxYears === null || s.minYears <= s.maxYears, {
    message: "Minimum years of experience can't be more than the maximum.",
    path: ["maxYears"],
  });
export type SourcingSpec = z.infer<typeof sourcingSpecSchema>;

/** Stored jsonb → typed, or null when it no longer parses. */
export function coerceSourcingSpec(value: unknown): SourcingSpec | null {
  const parsed = sourcingSpecSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/* ───────────────────────────── boolean strings ───────────────────────────── */

const OPERATOR = /^(AND|OR|NOT)$/i;

/**
 * One search term. Quotes and parentheses inside a term would break the
 * boolean, so they are dropped. A single plain word stays bare; anything else
 * (several words, "C++", "SAP-FICO", or a word that is itself AND/OR/NOT) is
 * quoted so the board treats it as one phrase.
 */
export function quoteSearchTerm(raw: string): string {
  const t = raw
    .replace(/["“”()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (t === "") return "";
  return /^[A-Za-z0-9]+$/.test(t) && !OPERATOR.test(t) ? t : `"${t}"`;
}

/** Case-insensitive de-duplication, first spelling wins. */
function uniqueTerms(terms: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of terms) {
    const q = quoteSearchTerm(t);
    const key = q.toLowerCase();
    if (q === "" || seen.has(key)) continue;
    seen.add(key);
    out.push(q);
  }
  return out;
}

/** `a`, or `(a OR b OR c)`; "" when there is nothing to say. */
function anyOf(terms: readonly string[]): string {
  const u = uniqueTerms(terms);
  if (u.length === 0) return "";
  return u.length === 1 ? (u[0] ?? "") : `(${u.join(" OR ")})`;
}

/** Every group must match (AND), and none of `exclude` (NOT). */
function booleanString(groups: readonly (readonly string[])[], exclude: readonly string[]) {
  const all = groups
    .map(anyOf)
    .filter((g) => g !== "")
    .join(" AND ");
  const none = anyOf(exclude);
  if (none === "") return all;
  return all === "" ? `NOT ${none}` : `${all} NOT ${none}`;
}

const skillGroups = (spec: SourcingSpec) => spec.mustHaveSkills.map((s) => [s.name, ...s.synonyms]);

/** Plain-text de-duplication for the filter lists (no quoting). */
function uniquePlain(values: readonly string[]): string[] {
  const seen = new Set<string>();
  return values
    .map((v) => v.trim())
    .filter((v) => {
      const key = v.toLowerCase();
      if (v === "" || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export const naukriSearchSchema = z.object({
  /** For Resdex's keyword box with boolean on. */
  keywords: z.string(),
  filters: z.object({
    minExperience: z.number().int().nullable(),
    maxExperience: z.number().int().nullable(),
    locations: z.array(z.string()),
    noticePeriodDaysMax: z.number().int().nullable(),
  }),
});
export type NaukriSearch = z.infer<typeof naukriSearchSchema>;

/**
 * Naukri Resdex: one boolean string carrying the titles, every must-have
 * (each with its synonyms) and the companies to leave out, e.g.
 * `("Accounts Payable Analyst" OR "AP Analyst") AND ("Accounts Payable" OR AP) NOT Genpact`.
 * Excluding a company by keyword also drops CVs that merely mention it.
 */
export function buildNaukriSearch(spec: SourcingSpec): NaukriSearch {
  return {
    keywords: booleanString([spec.titles, ...skillGroups(spec)], spec.excludedCompanies),
    filters: {
      minExperience: spec.minYears,
      maxExperience: spec.maxYears,
      locations: uniquePlain(spec.locations),
      noticePeriodDaysMax: spec.noticePeriodDaysMax,
    },
  };
}

export const linkedInSearchSchema = z.object({
  /** For LinkedIn Recruiter's Keywords box. */
  keywords: z.string(),
  titles: z.array(z.string()),
  locations: z.array(z.string()),
  companies: z.array(z.string()),
  excludedCompanies: z.array(z.string()),
  yearsOfExperience: z.object({
    min: z.number().int().nullable(),
    max: z.number().int().nullable(),
  }),
});
export type LinkedInSearch = z.infer<typeof linkedInSearchSchema>;

/**
 * LinkedIn Recruiter: titles, locations and companies each have their own
 * filter there, so the keyword string carries only the must-have skills, e.g.
 * `("Accounts Payable" OR AP) AND (SAP OR "SAP FICO")`.
 */
export function buildLinkedInSearch(spec: SourcingSpec): LinkedInSearch {
  return {
    keywords: booleanString(skillGroups(spec), []),
    titles: uniquePlain(spec.titles),
    locations: uniquePlain(spec.locations),
    companies: uniquePlain(spec.targetCompanies),
    excludedCompanies: uniquePlain(spec.excludedCompanies),
    yearsOfExperience: { min: spec.minYears, max: spec.maxYears },
  };
}

/* ───────────────────────── protected characteristics ───────────────────────── */

/**
 * Words that would make a search select people on who they are rather than
 * what they can do. Kept short on purpose: it is a backstop to the prompt and
 * to the recruiter, not a full classifier.
 *
 * Not reused from bias-lexicon.ts: that list is about JD tone ("competitive",
 * "seasoned", "rockstar") and most of it is fine in a search, while it lacks
 * religion, caste, marital status and pregnancy.
 *
 * Deliberately left out because they are ordinary job terms: "fresher" on its
 * own (Indian usage for 0 years' experience), "single" (single sign-on),
 * "bachelor" (the degree), "black"/"white" (Six Sigma belts, whitepaper),
 * "maternity" (maternity cover roles) and surnames that are also religions.
 */
const PROTECTED_PATTERNS: readonly RegExp[] = [
  // age ("aged" is left out: "aged debt" is an accounts term)
  /\bage\b/gi,
  /\b(?:years?|yrs?)\s+old\b/gi,
  /\byoung(?:er|est)?\b/gi,
  /\byouthful\b/gi,
  /\bfreshers?\s+(?:under|below)\b/gi,
  /\bdigital\s+natives?\b/gi,
  /\bdate\s+of\s+birth\b/gi,
  /\bdob\b/gi,
  // gender
  /\b(?:fe)?males?\b/gi,
  /\b(?:wo)?m[ae]n\b/gi,
  /\blad(?:y|ies)\b/gi,
  /\bgentlem[ae]n\b/gi,
  /\b(?:boys?|girls?)\b/gi,
  /\bgender\b/gi,
  // marital status
  /\bmarital\b/gi,
  /\b(?:un)?married\b/gi,
  /\bdivorcee?d?\b/gi,
  /\bwidow(?:ed|er)?\b/gi,
  /\bspouse\b/gi,
  // religion and caste
  /\breligio(?:n|us)\b/gi,
  /\b(?:hindus?|muslims?|christians?|sikhs?|buddhists?|jewish|jews?)\b/gi,
  /\bcastes?\b/gi,
  /\b(?:brahmins?|dalits?)\b/gi,
  // nationality and ethnicity
  /\bnationality\b/gi,
  /\bnational\s+origin\b/gi,
  /\bethnic(?:ity)?\b/gi,
  /\brac(?:e|ial)\b/gi,
  /\bcaucasian\b/gi,
  /\bnative\s+(?:english\s+)?speakers?\b/gi,
  // disability
  /\bdisab(?:led|ility|ilities)\b/gi,
  /\bhandicap(?:ped)?\b/gi,
  /\bable[-\s]bodied\b/gi,
  // pregnancy
  /\bpregnan(?:t|cy)\b/gi,
];

function specStrings(spec: SourcingSpec): string[] {
  return [
    ...spec.titles,
    ...spec.mustHaveSkills.flatMap((s) => [s.name, ...s.synonyms]),
    ...spec.niceToHaveSkills,
    ...spec.locations,
    ...spec.targetCompanies,
    ...spec.excludedCompanies,
  ];
}

/**
 * The words in a spec that select on age, gender, marital status, religion,
 * caste, nationality or ethnicity, disability or pregnancy, as written, each
 * once. Empty = fine to save.
 */
export function findProtectedTerms(spec: SourcingSpec): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const text of specStrings(spec)) {
    for (const re of PROTECTED_PATTERNS) {
      for (const m of text.matchAll(re)) {
        const key = m[0].toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(m[0]);
      }
    }
  }
  return out;
}

/* ───────────────────────────── procedures ───────────────────────────── */

const requisitionIdInput = z.object({ requisitionId: z.string().uuid() });

export const requisitionSourcingBriefSchema = z.object({
  requisitionId: z.string().uuid(),
  /** `none` = no brief yet. */
  status: z.enum(["none", "saved"]),
  spec: sourcingSpecSchema.nullable(),
  /** Derived from `spec`; null when there is none. */
  naukri: naukriSearchSchema.nullable(),
  linkedin: linkedInSearchSchema.nullable(),
  /** Concurrency token: pass it back when saving. */
  updatedAt: z.string().nullable(),
  /** The tenant's `sourcing_spec` AI switch; off = write the search by hand. */
  draftingEnabled: z.boolean(),
  /** Model behind the last AI draft; null when written by hand. */
  model: z.string().nullable(),
});
export type RequisitionSourcingBriefView = z.infer<typeof requisitionSourcingBriefSchema>;

export const getRequisitionSourcingBriefInputSchema = requisitionIdInput;

export const generateRequisitionSourcingBriefInputSchema = requisitionIdInput;

export const saveRequisitionSourcingBriefInputSchema = requisitionIdInput.extend({
  updatedAt: z.string().datetime().nullable(),
  spec: sourcingSpecSchema,
});
export type SaveRequisitionSourcingBriefInput = z.infer<
  typeof saveRequisitionSourcingBriefInputSchema
>;

/* ───────────────────────────── partner portal (SRC-A2) ───────────────────────────── */

/**
 * The brief as a partner recruiter sees it: read-only, the two derived
 * searches and the nice-to-have skills, nothing else. The partner runs the
 * search in their OWN Naukri / LinkedIn Recruiter account and submits what
 * they find through the normal Submit flow.
 *
 * `.strict()` so the output validator refuses anything staff-side leaking
 * through (the model, prompt version, who edited it, the raw spec).
 */
export const partnerGetSourcingBriefInputSchema = requisitionIdInput;
export type PartnerGetSourcingBriefInput = z.infer<typeof partnerGetSourcingBriefInputSchema>;

export const partnerGetSourcingBriefOutputSchema = z
  .object({
    /** True only when the tenant has the `sourcing` module AND a brief that parses exists. */
    available: z.boolean(),
    naukri: naukriSearchSchema.nullable(),
    linkedin: linkedInSearchSchema.nullable(),
    niceToHaveSkills: z.array(z.string()),
    updatedAt: z.string().nullable(),
  })
  .strict();
export type PartnerGetSourcingBriefOutput = z.infer<typeof partnerGetSourcingBriefOutputSchema>;

/** What the partner sees when there is nothing to show (module off or no brief). */
export const PARTNER_SOURCING_BRIEF_UNAVAILABLE: PartnerGetSourcingBriefOutput = {
  available: false,
  naukri: null,
  linkedin: null,
  niceToHaveSkills: [],
  updatedAt: null,
};

/**
 * Stored spec → the partner view. Pure so the "nothing staff-side leaks"
 * rule is unit-tested: only the derived searches and the nice-to-haves leave.
 */
export function toPartnerSourcingBrief(
  storedSpec: unknown,
  updatedAt: string | null,
): PartnerGetSourcingBriefOutput {
  const spec = coerceSourcingSpec(storedSpec);
  if (!spec) return { ...PARTNER_SOURCING_BRIEF_UNAVAILABLE };
  return {
    available: true,
    naukri: buildNaukriSearch(spec),
    linkedin: buildLinkedInSearch(spec),
    niceToHaveSkills: [...spec.niceToHaveSkills],
    updatedAt,
  };
}
