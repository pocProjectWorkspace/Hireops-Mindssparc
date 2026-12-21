/**
 * DEMO-SOURCES — the sourcing-channel catalogue the admin Sources page, the
 * requisition "Publish" panel and the public apply page share.
 *
 * Two layers:
 *   - TRACKED_CHANNELS — the concrete places a JD is published (Naukri,
 *     LinkedIn, …). Each maps to an `application_source` category and has a
 *     key that rides on the apply link as `?src=<key>`, so an application that
 *     arrives through it lands with `source = <category>` and
 *     `source_detail = <key>`. Works today without any board integration.
 *   - SOURCE_CONFIG_FIELDS — what an admin fills in when configuring a source
 *     category on /admin/sources. Stored in tenant_application_sources.config
 *     (a string map); the Publish panel reads the job-board selection from it.
 *
 * Direct posting through a board's own API is a per-board work package; the
 * UI says so wherever it would otherwise imply a live integration.
 */

import { sourcingFoundOnLabel } from "@hireops/api-types";

export type ApplySource = "career_site" | "referral" | "job_board" | "whatsapp";

export interface TrackedChannel {
  key: string;
  label: string;
  source: ApplySource;
  /** Accepts an XML job feed (Indeed-style) as a way to receive postings. */
  acceptsFeed?: boolean;
}

export const TRACKED_CHANNELS: readonly TrackedChannel[] = [
  { key: "naukri", label: "Naukri", source: "job_board", acceptsFeed: true },
  { key: "linkedin", label: "LinkedIn", source: "job_board", acceptsFeed: true },
  { key: "indeed", label: "Indeed", source: "job_board", acceptsFeed: true },
  { key: "foundit", label: "foundit (Monster)", source: "job_board", acceptsFeed: true },
  { key: "instahyre", label: "Instahyre", source: "job_board" },
  { key: "iimjobs", label: "iimjobs / hirist", source: "job_board" },
  { key: "cutshort", label: "Cutshort", source: "job_board" },
  { key: "whatsapp", label: "WhatsApp", source: "whatsapp" },
  { key: "employee_referral", label: "Employee referral", source: "referral" },
  { key: "careers_page", label: "Company careers page", source: "career_site" },
];

const BY_KEY = new Map(TRACKED_CHANNELS.map((c) => [c.key, c]));

export function trackedChannel(key: string | null | undefined): TrackedChannel | null {
  if (!key) return null;
  return BY_KEY.get(key.toLowerCase()) ?? null;
}

/**
 * Human label for an application's source_detail ("naukri" → "Naukri").
 * SRC-A3: also the sourcing "found on" boards ("naukri_resdex" → "Naukri
 * Resdex"). Those are NOT tracked apply-link channels (a search seat is not a
 * place a JD is published), so they stay out of TRACKED_CHANNELS.
 */
export function sourceDetailLabel(key: string): string {
  return trackedChannel(key)?.label ?? sourcingFoundOnLabel(key) ?? key.replace(/_/g, " ");
}

export const JOB_BOARD_KEYS = TRACKED_CHANNELS.filter((c) => c.source === "job_board").map(
  (c) => c.key,
);

// ─────────────────────────── admin config fields ───────────────────────────

export type ConfigFieldType = "text" | "number" | "select" | "toggle" | "boards" | "url";

export interface ConfigField {
  key: string;
  label: string;
  type: ConfigFieldType;
  hint?: string;
  placeholder?: string;
  options?: { value: string; label: string }[];
  /** Shown as "Available in rollout" — the field is recorded, nothing acts on it yet. */
  rollout?: boolean;
}

export interface SourceConfigSpec {
  /** One line on how candidates arrive through this source today. */
  howItWorks: string;
  /** Whether intake through this source works end to end today. */
  liveToday: boolean;
  fields: ConfigField[];
}

const YES_NO = [
  { value: "yes", label: "Yes" },
  { value: "no", label: "No" },
];

export const SOURCE_CONFIG_FIELDS: Record<string, SourceConfigSpec> = {
  career_site: {
    howItWorks:
      "Every posted, public requisition gets an apply page. Candidates upload a CV, answer the screening questions and give consent; the CV is parsed and scored on arrival.",
    liveToday: true,
    fields: [
      {
        key: "auto_publish",
        label: "Publish posted roles automatically",
        type: "toggle",
        options: YES_NO,
        hint: "When on, a requisition's apply page goes live as soon as it is posted.",
      },
      {
        key: "careers_page_url",
        label: "Company careers page",
        type: "url",
        placeholder: "https://careers.example.com",
        hint: "Where your careers page links to the apply pages.",
      },
      {
        key: "default_expiry_days",
        label: "Close the apply page after (days)",
        type: "number",
        placeholder: "60",
      },
      {
        key: "require_screening_answers",
        label: "Ask notice period and CTC on apply",
        type: "toggle",
        options: YES_NO,
      },
    ],
  },
  job_board: {
    howItWorks:
      "Each selected board gets a tracked apply link (…/apply/<role>?src=<board>) to paste into the board's posting, and the feed-capable boards can pull the XML job feed. Every application is tagged with the board it came from.",
    liveToday: true,
    fields: [
      {
        key: "boards",
        label: "Boards you post on",
        type: "boards",
        hint: "Each one gets its own tracked link on the requisition's Publish panel.",
      },
      {
        key: "posting_method",
        label: "How jobs reach the boards",
        type: "select",
        options: [
          { value: "tracked_link", label: "Tracked apply link pasted into each posting" },
          { value: "xml_feed", label: "Boards pull the XML job feed" },
          { value: "direct_api", label: "Direct posting through the board's API (rollout)" },
        ],
      },
      {
        key: "posting_duration_days",
        label: "Keep postings live for (days)",
        type: "number",
        placeholder: "30",
      },
      {
        key: "naukri_employer_id",
        label: "Naukri RMS / employer ID",
        type: "text",
        placeholder: "e.g. 1234567",
        rollout: true,
      },
      {
        key: "linkedin_company_page",
        label: "LinkedIn company page",
        type: "url",
        placeholder: "https://www.linkedin.com/company/…",
        rollout: true,
      },
      { key: "indeed_employer_id", label: "Indeed employer ID", type: "text", rollout: true },
    ],
  },
  referral: {
    howItWorks:
      "Employees share the referral apply link; applications arrive tagged as referrals. Referral bonuses are tracked outside the platform today.",
    liveToday: true,
    fields: [
      {
        key: "who_can_refer",
        label: "Who can refer",
        type: "select",
        options: [
          { value: "all_employees", label: "All employees" },
          { value: "managers", label: "People managers only" },
        ],
      },
      {
        key: "bonus_policy",
        label: "Referral bonus policy",
        type: "text",
        placeholder: "e.g. ₹50,000 after 90 days",
      },
      {
        key: "share_message",
        label: "Default share message",
        type: "text",
        placeholder: "We're hiring — apply here",
      },
    ],
  },
  whatsapp: {
    howItWorks:
      "Recruiters share the WhatsApp apply link with candidates or groups; applications are tagged WhatsApp. A WhatsApp Business inbox is a rollout item.",
    liveToday: true,
    fields: [
      {
        key: "business_number",
        label: "WhatsApp Business number",
        type: "text",
        placeholder: "+91 …",
        rollout: true,
      },
      {
        key: "share_message",
        label: "Default share message",
        type: "text",
        placeholder: "Hi! We're hiring for …",
      },
    ],
  },
  partner_empanelled: {
    howItWorks:
      "Empanelled agencies see the roles you assign them in the partner portal and submit candidates there. Duplicate checks and ownership windows apply automatically.",
    liveToday: true,
    fields: [
      {
        key: "default_exclusivity_days",
        label: "Default ownership window (days)",
        type: "number",
        placeholder: "90",
        hint: "An agency's agreement can override this.",
      },
      {
        key: "max_submissions_per_role",
        label: "Max submissions per agency per role",
        type: "number",
        placeholder: "10",
      },
      {
        key: "auto_assign_new_roles",
        label: "Offer new roles to all empanelled agencies",
        type: "toggle",
        options: YES_NO,
      },
    ],
  },
  partner_adhoc: {
    howItWorks: "One-off agencies are invited to a single role in the partner portal.",
    liveToday: true,
    fields: [
      {
        key: "approval_required",
        label: "TA lead approves ad-hoc agencies",
        type: "toggle",
        options: YES_NO,
      },
      {
        key: "default_exclusivity_days",
        label: "Ownership window (days)",
        type: "number",
        placeholder: "60",
      },
    ],
  },
  bulk_upload: {
    howItWorks:
      "Recruiters drop a batch of CVs on a requisition; each is parsed, de-duplicated against existing candidates and scored. Failures are listed with a reason.",
    liveToday: true,
    fields: [
      {
        key: "who_can_upload",
        label: "Who can upload",
        type: "select",
        options: [
          { value: "recruiters", label: "Recruiters" },
          { value: "recruiters_and_hms", label: "Recruiters and hiring managers" },
        ],
      },
      {
        key: "max_files_per_batch",
        label: "Max CVs per batch",
        type: "number",
        placeholder: "100",
      },
    ],
  },
  agency_search: {
    howItWorks:
      "Retained search firms send shortlists; recruiters add them as candidates against the role.",
    liveToday: true,
    fields: [
      { key: "firm_name", label: "Search firm", type: "text" },
      {
        key: "fee_basis",
        label: "Fee basis",
        type: "text",
        placeholder: "e.g. 20% of first-year CTC",
      },
    ],
  },
  talent_pool: {
    howItWorks: "Past applicants who consented to the talent pool can be re-engaged for new roles.",
    liveToday: true,
    fields: [
      {
        key: "consent_months",
        label: "Keep consented profiles for (months)",
        type: "number",
        placeholder: "12",
      },
    ],
  },
};

/** The job boards an admin selected for the tenant (comma list in config.boards). */
export function selectedBoards(config: Record<string, string> | undefined): TrackedChannel[] {
  const raw = config?.boards ?? "";
  const keys = raw
    .split(",")
    .map((k) => k.trim())
    .filter(Boolean);
  const chosen = keys
    .map((k) => trackedChannel(k))
    .filter((c): c is TrackedChannel => !!c && c.source === "job_board");
  return chosen;
}
