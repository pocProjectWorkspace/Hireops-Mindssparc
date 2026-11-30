"use client";

import { useEffect, useState, type ChangeEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { Button, Input } from "@hireops/ui";
import {
  DEFAULT_APPLY_SCREENING_POLICY,
  NOTICE_PERIOD_MAX_DAYS,
  type ApplyScreeningPolicy,
  type DiversityCaptureConfig,
  type ScreeningAnswersInput,
} from "@hireops/api-types";
import { trpc } from "@/lib/trpc-client";
import {
  DiversitySelfIdFields,
  hasAnyAnswer,
  selectionsToAnswers,
  type DiversitySelections,
} from "@/components/diversity/DiversitySelfIdFields";
import { trackedChannel } from "@/lib/source-channels";

/**
 * Candidate apply form (CRS-01). Mobile-first single column. Uses
 * useState + zod (the established portal pattern from LoginForm)
 * rather than react-hook-form to keep the dep surface flat.
 *
 * Flow:
 *   1. Fill fields + pick a resume.
 *   2. Submit POSTs the resume to /api/upload/resume (public endpoint),
 *      then calls submitApplication via the unauthenticated tRPC link.
 *   3. On success, route to ./submitted?ref=<8-char-ref>.
 *
 * Validation is shared with the server-side zod schema by mirroring
 * field shapes; the server is authoritative (zodError surfaces inline
 * via the per-field errors map).
 *
 * Out of scope here (noted in the CRS-01 ticket):
 *   - CAPTCHA / rate limit / abuse defences (POC traffic).
 *   - Phone format strict validation beyond the server's normalisation.
 *   - "How did you hear" → mapping to applications.source enum (best-
 *     effort; verbatim string is also sent so the dedup attempt row
 *     keeps the raw answer).
 */

const APPLY_FORM_CONSENT_VERSION = "v1-2026-05";
const MAX_RESUME_BYTES = 10 * 1024 * 1024;
const ALLOWED_RESUME_MIME = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

/**
 * Maps the candidate's "How did you hear about us?" answer to the
 * application source enum. Falls back to career_site. The verbatim
 * answer is also sent separately so the audit row keeps the
 * unmapped detail (e.g. "via my manager Rohit").
 */
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function UploadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

function mapSourceText(text: string): "career_site" | "referral" | "job_board" | "whatsapp" {
  const t = text.trim().toLowerCase();
  if (!t) return "career_site";
  if (/\b(linkedin|naukri|indeed|hirist|monster|instahyre|cutshort)\b/.test(t)) return "job_board";
  if (/\b(refer|friend|colleague|employee|via|told)\b/.test(t)) return "referral";
  if (/\bwhatsapp\b/.test(t)) return "whatsapp";
  return "career_site";
}

/**
 * E.164 input is compacted ("+91 98765-43210" → "+919876543210"); anything
 * else is sent as typed. The server places a bare national number in the
 * applicant's / tenant's country for dedup (BUG-5) — no client-side country
 * is assumed here.
 */
function normalisePhoneForSubmit(raw: string): string {
  const trimmed = raw.trim();
  if (/^\+\d{8,15}$/.test(trimmed.replace(/[\s-]/g, ""))) {
    return trimmed.replace(/[\s-]/g, "");
  }
  return trimmed; // let server-side validation reject malformed input
}

/** Optional whole-number text input → number | undefined (blank = not answered). */
const optionalWholeNumber = (max: number, msg: string) =>
  z
    .string()
    .trim()
    .optional()
    .refine(
      (v) => !v || (/^\d+$/.test(v.replace(/,/g, "")) && Number(v.replace(/,/g, "")) <= max),
      msg,
    );

/** Annual CTC typed in rupees → INR paise (minor units), or undefined when blank. */
function rupeesToPaise(v: string | undefined): number | undefined {
  if (!v) return undefined;
  const n = Number(v.replace(/,/g, ""));
  return Number.isFinite(n) ? Math.round(n * 100) : undefined;
}

const fieldSchema = z.object({
  fullName: z.string().trim().min(1, "Required").max(200),
  email: z.string().trim().email("Enter a valid email"),
  phone: z
    .string()
    .trim()
    .min(8, "Enter a valid phone number")
    .max(40)
    .refine((v) => /^\+?\d[\d\s-]{7,}$/.test(v), "Digits only, with or without country code"),
  linkedinUrl: z
    .string()
    .trim()
    .optional()
    .refine((v) => !v || /^https?:\/\/.+/i.test(v), "Must start with http:// or https://"),
  sourceText: z.string().trim().max(200).optional(),
  // PC-7 screening questions — optional unless the tenant's candidate-field
  // policy requires them (checked after parse, see requiredScreeningErrors).
  noticePeriodDays: optionalWholeNumber(NOTICE_PERIOD_MAX_DAYS, "Days, 0–365"),
  currentCtc: optionalWholeNumber(1_000_000_000, "Whole rupees per year"),
  expectedCtc: optionalWholeNumber(1_000_000_000, "Whole rupees per year"),
  currentLocation: z.string().trim().max(200).optional(),
  resume: z
    .instanceof(File, { message: "Choose your CV" })
    .refine((f) => f.size <= MAX_RESUME_BYTES, "File must be ≤ 10 MB")
    .refine((f) => ALLOWED_RESUME_MIME.has(f.type), "PDF or DOCX only"),
  consentGiven: z.literal(true, { message: "Consent is required to apply" }),
});

type FieldErrors = Partial<Record<keyof z.infer<typeof fieldSchema>, string>>;

interface ApplyFormProps {
  requisitionId: string;
  tenantDisplayName: string;
  positionTitle: string;
  tenantSlug: string;
  reqSlug: string;
  /** PC-7 — which screening questions the tenant requires (default: none). */
  screeningPolicy?: ApplyScreeningPolicy;
  /** PC-26 — optional diversity self-ID section; absent / disabled = not shown. */
  diversityCapture?: DiversityCaptureConfig;
  /**
   * DEMO-SOURCES — the `?src=` key of a tracked apply link. When it names a
   * known channel the application is attributed to it (source category +
   * source_detail) and the "How did you hear" question is not asked.
   */
  trackedSource?: string | null;
}

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/trpc$/, "") ??
  "http://localhost:3001";

export function ApplyForm({
  requisitionId,
  tenantDisplayName,
  positionTitle,
  tenantSlug,
  reqSlug,
  screeningPolicy = DEFAULT_APPLY_SCREENING_POLICY,
  diversityCapture,
  trackedSource = null,
}: ApplyFormProps) {
  void positionTitle;
  const tracked = trackedChannel(trackedSource);
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [sourceText, setSourceText] = useState("");
  const [noticePeriodDays, setNoticePeriodDays] = useState("");
  const [currentCtc, setCurrentCtc] = useState("");
  const [expectedCtc, setExpectedCtc] = useState("");
  const [currentLocation, setCurrentLocation] = useState("");
  const [resume, setResume] = useState<File | null>(null);
  const [consentGiven, setConsentGiven] = useState(false);
  // PC-26 — empty = "prefer not to say" for every category (the default).
  const [diversity, setDiversity] = useState<DiversitySelections>({});
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitState, setSubmitState] = useState<
    | { kind: "idle" }
    | { kind: "uploading" }
    | { kind: "submitting" }
    | { kind: "error"; msg: string }
  >({ kind: "idle" });

  // Hydration marker — Playwright (and any other browser test) can wait
  // for [data-hydrated="true"] before interacting. Without this, a click
  // can fire before React attaches the onSubmit handler and the form
  // does a native GET with the field values in the querystring.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);

  const submitMutation = trpc.submitApplication.useMutation();
  const isSubmitting = submitState.kind === "uploading" || submitState.kind === "submitting";

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setResume(f);
    setFieldErrors((p) => ({ ...p, resume: undefined }));
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setFieldErrors({});

    const parsed = fieldSchema.safeParse({
      fullName,
      email,
      phone,
      linkedinUrl: linkedinUrl || undefined,
      sourceText: sourceText || undefined,
      noticePeriodDays: noticePeriodDays || undefined,
      currentCtc: currentCtc || undefined,
      expectedCtc: expectedCtc || undefined,
      currentLocation: currentLocation || undefined,
      resume,
      consentGiven,
    });
    const requiredErrs: FieldErrors = {};
    if (screeningPolicy.noticePeriodRequired && !noticePeriodDays.trim())
      requiredErrs.noticePeriodDays = "Required";
    if (screeningPolicy.expectedSalaryRequired && !expectedCtc.trim())
      requiredErrs.expectedCtc = "Required";
    if (screeningPolicy.currentLocationRequired && !currentLocation.trim())
      requiredErrs.currentLocation = "Required";
    if (!parsed.success || Object.keys(requiredErrs).length > 0) {
      const errs: FieldErrors = { ...requiredErrs };
      for (const issue of parsed.success ? [] : parsed.error.issues) {
        const key = issue.path[0] as keyof FieldErrors | undefined;
        if (key && !errs[key]) errs[key] = issue.message;
      }
      setFieldErrors(errs);
      return;
    }
    if (!parsed.success) return;

    const screening: ScreeningAnswersInput = {
      noticePeriodDays: parsed.data.noticePeriodDays
        ? Number(parsed.data.noticePeriodDays.replace(/,/g, ""))
        : undefined,
      currentSalaryInrPaise: rupeesToPaise(parsed.data.currentCtc),
      expectedSalaryInrPaise: rupeesToPaise(parsed.data.expectedCtc),
      currentLocation: parsed.data.currentLocation || undefined,
    };

    setSubmitState({ kind: "uploading" });
    let storageKey: string;
    try {
      const fd = new FormData();
      fd.append("file", parsed.data.resume);
      // C2-F7 / PP9 — lets the upload apply this employer's file limits.
      fd.append("tenantSlug", tenantSlug);
      const res = await fetch(`${API_BASE}/api/upload/resume`, { method: "POST", body: fd });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error ?? `Upload failed (${res.status})`);
      }
      const json = (await res.json()) as { storageKey: string };
      storageKey = json.storageKey;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resume upload failed";
      setSubmitState({ kind: "error", msg });
      return;
    }

    setSubmitState({ kind: "submitting" });
    try {
      const result = await submitMutation.mutateAsync({
        requisitionId,
        resumeUploadKey: storageKey,
        applicant: {
          fullName: parsed.data.fullName,
          email: parsed.data.email,
          phone: normalisePhoneForSubmit(parsed.data.phone),
          linkedinUrl: parsed.data.linkedinUrl,
          sourceText: tracked ? tracked.label : parsed.data.sourceText,
          locationCountry: "IN",
        },
        source: tracked ? tracked.source : mapSourceText(parsed.data.sourceText ?? ""),
        sourceDetail: tracked ? tracked.key : undefined,
        consentVersion: APPLY_FORM_CONSENT_VERSION,
        screening,
        // PC-26 — sent only when the candidate actively chose an answer.
        diversitySelfId:
          diversityCapture?.enabled && hasAnyAnswer(diversity)
            ? {
                disclosureVersion: diversityCapture.disclosureVersion,
                answers: selectionsToAnswers(diversityCapture, diversity),
              }
            : undefined,
      });
      const ref = result.applicationId.slice(0, 8);
      router.push(`/t/${tenantSlug}/apply/${reqSlug}/submitted?ref=${ref}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Submission failed";
      setSubmitState({ kind: "error", msg });
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-5"
      aria-label="Apply for this role"
      data-hydrated={hydrated ? "true" : "false"}
    >
      <Input
        label="Full name"
        type="text"
        required
        autoComplete="name"
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        error={fieldErrors.fullName}
      />
      <Input
        label="Email"
        type="email"
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fieldErrors.email}
      />
      <Input
        label="Phone"
        type="tel"
        required
        autoComplete="tel"
        hint="Best with the country code, e.g. +44 20 7946 0958."
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        error={fieldErrors.phone}
      />
      <Input
        label="LinkedIn (optional)"
        type="text"
        autoComplete="url"
        placeholder="https://www.linkedin.com/in/…"
        value={linkedinUrl}
        onChange={(e) => setLinkedinUrl(e.target.value)}
        error={fieldErrors.linkedinUrl}
      />
      {tracked ? null : (
        <Input
          label="How did you hear about us? (optional)"
          type="text"
          value={sourceText}
          onChange={(e) => setSourceText(e.target.value)}
          error={fieldErrors.sourceText}
        />
      )}

      {/* PC-7 — screening questions. Optional by default; a tenant can make
          notice period / expected CTC / current location required through its
          candidate-field policy. */}
      <fieldset className="flex flex-col gap-5">
        <legend className="mb-1 text-sm font-semibold text-neutral-800">
          A few quick questions
        </legend>
        <Input
          label={`Notice period, in days${screeningPolicy.noticePeriodRequired ? "" : " (optional)"}`}
          type="text"
          inputMode="numeric"
          required={screeningPolicy.noticePeriodRequired}
          placeholder="e.g. 60"
          value={noticePeriodDays}
          onChange={(e) => setNoticePeriodDays(e.target.value)}
          error={fieldErrors.noticePeriodDays}
        />
        <Input
          label={`Current location${screeningPolicy.currentLocationRequired ? "" : " (optional)"}`}
          type="text"
          autoComplete="address-level2"
          required={screeningPolicy.currentLocationRequired}
          placeholder="City, e.g. Pune"
          value={currentLocation}
          onChange={(e) => setCurrentLocation(e.target.value)}
          error={fieldErrors.currentLocation}
        />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Input
            label="Current CTC, ₹ per year (optional)"
            type="text"
            inputMode="numeric"
            placeholder="e.g. 1200000"
            value={currentCtc}
            onChange={(e) => setCurrentCtc(e.target.value)}
            error={fieldErrors.currentCtc}
          />
          <Input
            label={`Expected CTC, ₹ per year${screeningPolicy.expectedSalaryRequired ? "" : " (optional)"}`}
            type="text"
            inputMode="numeric"
            required={screeningPolicy.expectedSalaryRequired}
            placeholder="e.g. 1500000"
            value={expectedCtc}
            onChange={(e) => setExpectedCtc(e.target.value)}
            error={fieldErrors.expectedCtc}
          />
        </div>
      </fieldset>

      {/* PC-26 — optional, voluntary diversity self-identification. */}
      {diversityCapture ? (
        <DiversitySelfIdFields
          config={diversityCapture}
          selections={diversity}
          onChange={setDiversity}
          idPrefix="apply-diversity"
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="resume" className="text-sm font-medium text-neutral-700">
          Resume
          <span className="ml-1 text-status-error-500" aria-hidden="true">
            *
          </span>
        </label>
        {/*
         * Drop-zone-styled affordance. The native <input type="file"> keeps
         * its exact id / name / accept / onChange semantics (Playwright and
         * every browser feature still target it directly); the dashed frame
         * and the selected-file summary are purely visual chrome around it.
         */}
        <div
          className={
            "rounded-lg border border-dashed bg-neutral-50 p-4 transition-colors " +
            (fieldErrors.resume
              ? "border-status-error-400"
              : resume
                ? "border-brand-300 bg-brand-50"
                : "border-neutral-300")
          }
        >
          <div className="mb-3 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-neutral-400 ring-1 ring-neutral-200"
            >
              <UploadIcon />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-neutral-800">
                {resume ? resume.name : "Upload your CV"}
              </p>
              <p className="text-xs text-neutral-500">
                {resume
                  ? `${formatBytes(resume.size)}, choose another to replace`
                  : "PDF or DOCX, up to 10 MB"}
              </p>
            </div>
          </div>
          <input
            id="resume"
            name="resume"
            type="file"
            accept="application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={onFileChange}
            aria-invalid={fieldErrors.resume ? true : undefined}
            aria-describedby={fieldErrors.resume ? "resume-error" : "resume-hint"}
            className="block min-h-[44px] w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-900 file:mr-3 file:rounded file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-700"
          />
        </div>
        {fieldErrors.resume ? (
          <p id="resume-error" className="text-sm text-status-error-700">
            {fieldErrors.resume}
          </p>
        ) : (
          <p id="resume-hint" className="text-sm text-neutral-500">
            We accept PDF or DOCX files up to 10 MB.
          </p>
        )}
      </div>

      {/*
       * Native checkbox + inline label so the privacy-policy link can
       * render in the consent copy. The @hireops/ui Checkbox accepts
       * string-only labels and onCheckedChange — both wrong for this
       * shape. Mobile target is the full row (44+ px), not just the box.
       */}
      <div className="flex flex-col gap-1 rounded-lg border border-neutral-200 bg-neutral-50 p-4">
        <label
          htmlFor="consent"
          className="flex min-h-[44px] items-start gap-3 text-sm text-neutral-700"
        >
          <input
            id="consent"
            name="consent"
            type="checkbox"
            checked={consentGiven}
            onChange={(e) => setConsentGiven(e.target.checked)}
            aria-invalid={fieldErrors.consentGiven ? true : undefined}
            aria-describedby={fieldErrors.consentGiven ? "consent-error" : undefined}
            className="mt-1 h-5 w-5 shrink-0 rounded border-neutral-300 text-brand-600 focus:ring-2 focus:ring-brand-500 focus:ring-offset-2"
          />
          <span>
            I consent to <strong>{tenantDisplayName}</strong> processing my personal data for
            recruitment purposes. See our{" "}
            <a
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-600 underline"
            >
              privacy policy
            </a>
            .
          </span>
        </label>
        {fieldErrors.consentGiven && (
          <p id="consent-error" className="ml-8 text-sm text-status-error-700">
            {fieldErrors.consentGiven}
          </p>
        )}
      </div>

      {submitState.kind === "error" && (
        <div
          role="alert"
          className="rounded-md border border-status-error-200 bg-status-error-50 px-3.5 py-2.5 text-sm text-status-error-800"
        >
          {submitState.msg}
        </div>
      )}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        fullWidth
        disabled={isSubmitting}
        loading={isSubmitting}
      >
        {submitState.kind === "uploading"
          ? "Uploading resume…"
          : submitState.kind === "submitting"
            ? "Submitting…"
            : "Submit application"}
      </Button>
    </form>
  );
}
