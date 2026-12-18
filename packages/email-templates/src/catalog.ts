import type { TemplateKey } from "@hireops/notifications";

/**
 * EMAIL TEMPLATE SLOT CATALOG (T1.4 / G09) — the single source of truth for
 * which copy in each of the 12 transactional templates a tenant may override.
 *
 * WHY THIS FILE IS THE ONE SOURCE:
 * The resolver (render.ts), the API catalog/validation procedures
 * (getEmailTemplateCatalog / upsertEmailTemplateOverride), the admin editor,
 * and the live preview ALL read this catalog. The default copy strings live
 * here (and, byte-identically, as the JSX fallbacks in each template) so an
 * admin edits against the SAME text the template ships with.
 *
 * THE HONESTY BOUNDARY (this is the G-class this ticket fixes):
 * Only the SUBJECT and the NAMED TEXT SLOTS below are editable. There is NO
 * raw-HTML / full-body editor — that would open HTML injection and would break
 * the data bindings. Layout, styles, and every dynamic DATA binding
 * (candidate name, position title, company name, references, dates, the .ics
 * attachment, links, salary, …) stay code-owned. Each slot declares the exact
 * interpolation tokens it may reference; an override that uses an unknown token
 * (or an unknown slot) is rejected by the API. A template with a caller-owned
 * body (agent_message) or a fully worker-composed body (sla_ops_alert) exposes
 * only what is genuinely static text — the catalog never pretends otherwise.
 *
 * A tenant with NO override row renders BYTE-IDENTICALLY to today: render.ts
 * only substitutes a slot/subject when an override string is present, otherwise
 * the template's own JSX fallback (unchanged) is emitted.
 */

/** One overridable text run. `defaultText` is the plain-text form of the
 * template's shipped copy (the JSX fallback may add inline emphasis/links —
 * those are layout, not overridable). `tokens` is the closed set of `{token}`
 * placeholders an override may reference. */
export interface EmailTemplateSlot {
  slotKey: string;
  label: string;
  defaultText: string;
  tokens: string[];
}

/** The subject spec for a template. `null` when the subject is composed by the
 * caller/worker at send time and is not tenant-overridable (agent_message uses
 * an approved subject; sla_ops_alert composes its own headline). */
export interface EmailTemplateSubjectSpec {
  defaultText: string;
  tokens: string[];
  /** Extra honesty note the editor surfaces (e.g. "used only as the fallback"). */
  note?: string;
}

export interface EmailTemplateCatalogEntry {
  templateKey: TemplateKey;
  label: string;
  /** One-line description of when the template sends — shown in the editor. */
  description: string;
  subject: EmailTemplateSubjectSpec | null;
  slots: EmailTemplateSlot[];
}

/** The shape the resolver + dispatcher pass into the render path. Undefined ⇒
 * default copy (byte-identical render). */
export interface EmailTemplateOverrides {
  subject?: string;
  slots?: Record<string, string>;
}

/**
 * Substitute `{token}` placeholders in a slot/subject override with the
 * template's data values. Unknown tokens are left verbatim (the API rejects
 * unknown tokens on save, so this only guards a stale override). Deliberately
 * simple + string-only — no expression language, no HTML.
 */
export function interpolateSlot(template: string, tokens: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = tokens[key];
    return value !== undefined ? value : match;
  });
}

// A shared sign-off + greeting default so the catalog and the JSX fallbacks
// cannot drift. (Kept as string literals in the templates too — this constant
// documents the canonical text.)
const CANDIDATE_SIGN_OFF = "— The {companyName} recruiting team";

/** The partner-facing equivalent, shared by the four partner.* templates. */
const PARTNER_SIGN_OFF = "— The {companyName} sourcing team";

export const EMAIL_TEMPLATE_CATALOG: Record<TemplateKey, EmailTemplateCatalogEntry> = {
  "candidate.application_received": {
    templateKey: "candidate.application_received",
    label: "Application received",
    description: "Sent to a candidate immediately after they submit an application.",
    subject: {
      defaultText: "We received your application for {positionTitle}",
      tokens: ["positionTitle"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Application received", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "Thank you for applying to {positionTitle} at {companyName}. Our recruiting team will review your application and reach out within the next few business days if there's a fit.",
        tokens: ["positionTitle", "companyName"],
      },
      {
        slotKey: "noAction",
        label: "No-action line",
        defaultText: "You don't need to do anything right now.",
        tokens: [],
      },
      {
        slotKey: "referenceLine",
        label: "Reference line",
        defaultText: "Reference: {applicationReference}",
        tokens: ["applicationReference"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
      {
        slotKey: "footer",
        label: "Footer disclaimer",
        defaultText:
          "This is an automated message. Please don't reply to this email. Replies are not monitored. If you need to reach the team, contact the recruiter who emails you next.",
        tokens: [],
      },
    ],
  },

  "candidate.stage_advanced": {
    templateKey: "candidate.stage_advanced",
    label: "Application advanced",
    description: "Sent when an application moves to a candidate-visible stage.",
    subject: {
      defaultText: "Update on your application: {positionTitle}",
      tokens: ["positionTitle"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Your application has moved forward",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "Your application for {positionTitle} at {companyName} has been advanced to {newStageLabel}.",
        tokens: ["positionTitle", "companyName", "newStageLabel"],
      },
      {
        slotKey: "noActionNote",
        label: "Next-steps line (when there is no action link)",
        defaultText: "The recruiting team will reach out with next steps shortly.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.application_closed": {
    templateKey: "candidate.application_closed",
    label: "Application closed",
    description:
      "Sent when the recruiting team does not take an application further, or it is withdrawn.",
    subject: {
      defaultText: "An update on your application: {positionTitle}",
      tokens: ["positionTitle"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "An update on your application",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph (not taken further)",
        defaultText:
          "Thank you for your interest in the {positionTitle} role at {companyName}. After careful consideration, we won't be taking your application further for this role.",
        tokens: ["positionTitle", "companyName"],
      },
      {
        slotKey: "closingNote",
        label: "Closing line (not taken further)",
        defaultText: "We appreciate the time you invested and wish you every success.",
        tokens: [],
      },
      {
        slotKey: "withdrawnBody",
        label: "Body paragraph (withdrawn)",
        defaultText:
          "Your application for {positionTitle} at {companyName} has been withdrawn. Thank you for the time you spent with us.",
        tokens: ["positionTitle", "companyName"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.offer_extended": {
    templateKey: "candidate.offer_extended",
    label: "Offer extended",
    description: "Sent to a candidate when an offer is extended (carries the review link).",
    subject: {
      defaultText: "Your offer of employment: {positionTitle} at {companyName}",
      tokens: ["positionTitle", "companyName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Offer of Employment", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "We're pleased to extend an offer of employment at {companyName} for the role of {positionTitle}.",
        tokens: ["companyName", "positionTitle"],
      },
      {
        slotKey: "reviewLine",
        label: "Review prompt",
        defaultText: "Please review the full offer and confirm your decision below.",
        tokens: [],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Review & Respond", tokens: [] },
      {
        slotKey: "privateNote",
        label: "Private-link note",
        defaultText:
          "This link is private to you and expires on {expiryAtFormatted}. If you didn't request this offer, please ignore this email.",
        tokens: ["expiryAtFormatted"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.interview_invitation": {
    templateKey: "candidate.interview_invitation",
    label: "Interview invitation",
    description: "Sent to a candidate when a recruiter schedules an interview round.",
    subject: {
      defaultText: "Interview invitation: {roundName} for {positionTitle}",
      tokens: ["roundName", "positionTitle"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Interview Invitation", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "You're invited to the {roundName} round for the {positionTitle} role at {companyName}.",
        tokens: ["roundName", "positionTitle", "companyName"],
      },
      {
        slotKey: "confirmLine",
        label: "Confirm prompt",
        defaultText: "Please confirm your attendance so we can finalise the panel.",
        tokens: [],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Confirm attendance", tokens: [] },
      {
        slotKey: "privateNote",
        label: "Private-link note",
        defaultText:
          "This link is private to you. If the timing doesn't work, reply to your recruiter to reschedule.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.ai_assessment_invitation": {
    templateKey: "candidate.ai_assessment_invitation",
    label: "AI assessment invitation",
    description: "Sent to a candidate when a recruiter sends an AI assessment link.",
    subject: {
      defaultText: "Your {roundName} for {positionTitle}",
      tokens: ["roundName", "positionTitle"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Your online assessment",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "You're invited to complete the {roundName} for the {positionTitle} role at {companyName}. It's a short set of open questions asked by AI software, and you answer by voice or by typing.",
        tokens: ["roundName", "positionTitle", "companyName"],
      },
      {
        slotKey: "timing",
        label: "Timing line",
        defaultText:
          "Take it whenever suits you before the link expires. There's no appointment to book.",
        tokens: [],
      },
      {
        slotKey: "ctaLabel",
        label: "Button label",
        defaultText: "Start assessment",
        tokens: [],
      },
      {
        slotKey: "privateNote",
        label: "Recording and privacy note",
        defaultText:
          "A person at {companyName} reads every answer and makes the decision. Your answers are recorded, and you'll be asked for permission before you start. This link is private to you, so please don't share it.",
        tokens: ["companyName"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.interview_cancelled": {
    templateKey: "candidate.interview_cancelled",
    label: "Interview cancelled",
    description: "Sent to a candidate when a scheduled interview round is cancelled.",
    subject: {
      defaultText: "Your {roundName} interview for {positionTitle} has been cancelled",
      tokens: ["roundName", "positionTitle"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Interview Cancelled", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "body1",
        label: "Body paragraph 1",
        defaultText:
          "We're writing to let you know that your {roundName} interview for the {positionTitle} role at {companyName} has been cancelled.",
        tokens: ["roundName", "positionTitle", "companyName"],
      },
      {
        slotKey: "body2",
        label: "Body paragraph 2",
        defaultText:
          "This does not affect your standing in the process. You remain an active candidate. Our recruiting team will be in touch shortly with next steps, and if a new time is needed you'll receive a fresh invitation to confirm.",
        tokens: [],
      },
      {
        slotKey: "body3",
        label: "Body paragraph 3",
        defaultText: "If you have any questions in the meantime, simply reply to your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.account_activation": {
    templateKey: "candidate.account_activation",
    label: "Account activation",
    description:
      "Sent when a candidate requests account activation (carries the set-password link).",
    subject: {
      defaultText: "Activate your {companyName} candidate account",
      tokens: ["companyName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Activate your account", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "You can now follow your applications and interviews with {companyName} in one place. Set a password to activate your candidate account.",
        tokens: ["companyName"],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Set your password", tokens: [] },
      {
        slotKey: "privateNote",
        label: "Private-link note",
        defaultText:
          "This link is private to you and can be used once. If it expires, just request a new one from the sign-in page. If you weren't expecting this, you can safely ignore it.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "candidate.agent_message": {
    templateKey: "candidate.agent_message",
    label: "Agent message (approved draft)",
    description:
      "Wrapper for an agent-drafted, recruiter-approved message. The body is the approved draft (not overridable); only the sign-off and the fallback subject are.",
    subject: {
      defaultText: "Update on your application: {positionTitle}",
      tokens: ["positionTitle"],
      note: "Used only as a fallback when the approved message carries no subject of its own.",
    },
    slots: [
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "recruiter.sla_breach_imminent": {
    templateKey: "recruiter.sla_breach_imminent",
    label: "SLA breach imminent (recruiter)",
    description: "Batched heads-up to a recruiter whose applications are near a stage-SLA breach.",
    subject: {
      defaultText: "Heads up: {applicationCount} {noun} near SLA breach",
      tokens: ["applicationCount", "noun"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Heads up: SLA breach imminent",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recruiterName},",
        tokens: ["recruiterName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "You have {applicationCount} {noun} approaching the stage SLA threshold. Quickest path: open the Hot Zone on your triage board.",
        tokens: ["applicationCount", "noun"],
      },
      { slotKey: "ctaLabel", label: "Link label", defaultText: "Open triage", tokens: [] },
      {
        slotKey: "footer",
        label: "Footer note",
        defaultText:
          "You're receiving this because you're a primary recruiter on these requisitions.",
        tokens: [],
      },
    ],
  },

  // Fully worker-composed body (headline / bodyLine / reason / actionLabel are
  // all data). Nothing static to override — subject is the composed headline.
  "recruiter.sla_ops_alert": {
    templateKey: "recruiter.sla_ops_alert",
    label: "SLA operational alert",
    description:
      "Operational alert to an admin-configured recipient. The headline, body, and reason are composed at send time, so there is no static copy to override.",
    subject: null,
    slots: [],
  },

  // R1.5a — the scheduled digest. The opposite case to sla_ops_alert above: the
  // six figures are data bindings (never overridable), but the surrounding copy
  // is real static text, so subject + four slots are genuinely editable.
  "recruiter.report_digest": {
    templateKey: "recruiter.report_digest",
    label: "Scheduled report digest",
    description:
      "Sent on the tenant's configured cadence (weekly / monthly) to the mailboxes nominated for report digests. Carries the executive board-pack headline numbers for the period that just closed.",
    subject: {
      defaultText: "{companyName} hiring digest — {periodLabel}",
      tokens: ["companyName", "periodLabel", "cadenceLabel"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Hiring digest", tokens: [] },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText: "Your {cadenceLabel} hiring digest for {companyName}, covering {periodLabel}.",
        tokens: ["cadenceLabel", "companyName", "periodLabel"],
      },
      {
        slotKey: "dashNote",
        label: "Em-dash explanation",
        defaultText:
          "An em dash means there was nothing to measure in this period — no offer extended, no hire made, or no requisition open. It is not a zero.",
        tokens: [],
      },
      { slotKey: "ctaLabel", label: "Link label", defaultText: "Open reports", tokens: [] },
    ],
  },

  "recruiter.offer_accepted": {
    templateKey: "recruiter.offer_accepted",
    label: "Offer accepted (recruiter)",
    description: "Sent to the recruiter when a candidate accepts an offer.",
    subject: {
      defaultText: "Offer accepted: {candidateName} for {positionTitle}",
      tokens: ["candidateName", "positionTitle"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Offer accepted", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recruiterName},",
        tokens: ["recruiterName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "{candidateName} accepted the offer for {positionTitle} on {acceptedAtFormatted}. Joining date: {joiningDate}.",
        tokens: ["candidateName", "positionTitle", "acceptedAtFormatted", "joiningDate"],
      },
      {
        slotKey: "workdayNote",
        label: "Follow-up line",
        defaultText: "The Workday Hire event has been queued. Onboarding paperwork follows next.",
        tokens: [],
      },
      { slotKey: "ctaLabel", label: "Link label", defaultText: "Open triage", tokens: [] },
      { slotKey: "signOff", label: "Sign-off", defaultText: "— HireOps", tokens: [] },
    ],
  },

  "recruiter.offer_declined": {
    templateKey: "recruiter.offer_declined",
    label: "Offer declined (recruiter)",
    description: "Sent to the recruiter when a candidate declines an offer.",
    subject: {
      defaultText: "Offer declined: {candidateName} for {positionTitle}",
      tokens: ["candidateName", "positionTitle"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Offer declined", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recruiterName},",
        tokens: ["recruiterName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "{candidateName} declined the offer for {positionTitle} on {declinedAtFormatted}.",
        tokens: ["candidateName", "positionTitle", "declinedAtFormatted"],
      },
      {
        slotKey: "noReason",
        label: "No-reason line (when the candidate gave no reason)",
        defaultText: "No reason was provided.",
        tokens: [],
      },
      { slotKey: "ctaLabel", label: "Link label", defaultText: "Open triage", tokens: [] },
      { slotKey: "signOff", label: "Sign-off", defaultText: "— HireOps", tokens: [] },
    ],
  },

  // P0.1A — the only partner-addressed template. Sent by internal staff
  // (admin / hr_ops) from the partner administration surface; carries the
  // single-use accept-invite link into the partner portal.
  "partner.invitation": {
    templateKey: "partner.invitation",
    label: "Partner user invitation",
    description:
      "Sent when internal staff invite a partner user into a partner org (carries the accept-invite link).",
    subject: {
      defaultText: "You're invited to {companyName}'s partner portal",
      tokens: ["companyName", "partnerOrgName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "You've been invited", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {inviteeName},",
        tokens: ["inviteeName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "{companyName} has invited you to join the {partnerOrgName} account on their partner portal, where you can see the requisitions they've opened to you and submit candidates against them. Set a password to activate your access.",
        tokens: ["companyName", "partnerOrgName"],
      },
      {
        slotKey: "ctaLabel",
        label: "Button label",
        defaultText: "Accept the invitation",
        tokens: [],
      },
      {
        slotKey: "expiryNote",
        label: "Expiry note",
        defaultText:
          "This link is private to you, can be used once, and expires on {expiresAtFormatted}. If it expires, ask your {companyName} contact to send a new one.",
        tokens: ["expiresAtFormatted", "companyName"],
      },
      {
        slotKey: "privateNote",
        label: "Not-expecting-this note",
        defaultText:
          "If you weren't expecting this invitation, you can safely ignore this email — no account is created until the link is used.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} sourcing team",
        tokens: ["companyName"],
      },
      {
        slotKey: "plainLinkNote",
        label: "Plain-link fallback lead-in",
        defaultText: "If the button doesn't work, paste this link into your browser:",
        tokens: [],
      },
    ],
  },

  // ── P0.4 — the three partner-facing lifecycle emails. Every slot below is
  // stage / date / candidate-name copy: requirements.md §6.3 keeps reasons,
  // scores, feedback and interviewer identities OUT of partner mail, so no
  // token exists here that could carry one even if a tenant wanted it to.
  "partner.submission_received": {
    templateKey: "partner.submission_received",
    label: "Partner submission received",
    description:
      "Sent to the submitting partner user when their candidate submission lands in the pipeline.",
    subject: {
      defaultText: "Submission received: {candidateName} for {requisitionTitle}",
      tokens: ["candidateName", "requisitionTitle", "companyName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Submission received", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {partnerContactName},",
        tokens: ["partnerContactName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "{companyName} has received your submission of {candidateName} for {requisitionTitle} on {submittedAtFormatted}. The candidate is in the pipeline and will be reviewed with everyone else under consideration for this role.",
        tokens: ["companyName", "candidateName", "requisitionTitle", "submittedAtFormatted"],
      },
      {
        slotKey: "nextStepsNote",
        label: "Next-steps line",
        defaultText:
          "You'll get an update here whenever this candidate reaches a new stage. No action is needed from you in the meantime.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: PARTNER_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "partner.stage_changed": {
    templateKey: "partner.stage_changed",
    label: "Partner candidate stage change",
    description:
      "Sent to the submitting partner user when their candidate reaches a partner-visible stage (stage + date only).",
    subject: {
      defaultText: "{candidateName} — {stageLabel}",
      tokens: ["candidateName", "stageLabel", "requisitionTitle", "companyName"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading (progress)",
        defaultText: "Candidate progress update",
        tokens: [],
      },
      {
        slotKey: "terminalHeading",
        label: "Heading (no longer progressing)",
        defaultText: "Candidate update",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {partnerContactName},",
        tokens: ["partnerContactName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph (progress)",
        defaultText:
          "{candidateName}, whom you submitted for {requisitionTitle} at {companyName}, moved to {stageLabel} on {changedAtFormatted}.",
        tokens: [
          "candidateName",
          "requisitionTitle",
          "companyName",
          "stageLabel",
          "changedAtFormatted",
        ],
      },
      {
        slotKey: "terminalBody",
        label: "Body paragraph (no longer progressing)",
        defaultText:
          "{candidateName}, whom you submitted for {requisitionTitle} at {companyName}, is no longer progressing. The application was moved to {stageLabel} on {changedAtFormatted}.",
        tokens: [
          "candidateName",
          "requisitionTitle",
          "companyName",
          "stageLabel",
          "changedAtFormatted",
        ],
      },
      {
        slotKey: "privacyNote",
        label: "Privacy note",
        defaultText:
          "Stage and date are the whole update — interview feedback, assessments and internal notes stay with the {companyName} hiring team.",
        tokens: ["companyName"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: PARTNER_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "partner.claim_expiry_warning": {
    templateKey: "partner.claim_expiry_warning",
    label: "Partner claim expiring",
    description:
      "Sent once, ahead of a partner's candidate ownership claim expiring — the lead time is the tenant's partner setting (default 14 days).",
    subject: {
      defaultText: "Your claim on {candidateName} expires on {expiresAtFormatted}",
      tokens: ["candidateName", "expiresAtFormatted", "companyName"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Your candidate claim expires soon",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {partnerContactName},",
        tokens: ["partnerContactName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText:
          "Your ownership claim on {candidateName} with {companyName} expires on {expiresAtFormatted}.",
        tokens: ["candidateName", "companyName", "expiresAtFormatted"],
      },
      {
        slotKey: "meaningNote",
        label: "What expiry means",
        defaultText:
          "Until then the candidate is attributed to you exclusively. After that date the exclusivity lapses: the same candidate may be submitted again by another partner, and attribution would follow that submission instead.",
        tokens: [],
      },
      {
        slotKey: "contactNote",
        label: "Who to contact",
        defaultText:
          "If you believe this candidate should stay attributed to you, speak to your {companyName} contact before the expiry date.",
        tokens: ["companyName"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: PARTNER_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  // ─── PC-8 / PC-9 / PC-10 — in-app interview scheduling ───

  "candidate.interview_slot_offer": {
    templateKey: "candidate.interview_slot_offer",
    label: "Choose an interview time",
    description:
      "Sent to a candidate with a private link to pick an interview time — on a first booking, when they ask to reschedule, or when a panellist can no longer attend.",
    subject: {
      defaultText: "Choose a time: {roundName} for {positionTitle}",
      tokens: ["roundName", "positionTitle"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Choose your interview time",
        tokens: [],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro (first booking)",
        defaultText:
          "You're invited to the {roundName} round for the {positionTitle} role at {companyName}. Pick the time that suits you best.",
        tokens: ["roundName", "positionTitle", "companyName"],
      },
      {
        slotKey: "introReschedule",
        label: "Intro (reschedule)",
        defaultText:
          "Here are new times for your {roundName} round for {positionTitle}. Pick the one that suits you best.",
        tokens: ["roundName", "positionTitle"],
      },
      {
        slotKey: "introPanelUnavailable",
        label: "Intro (an interviewer can't attend)",
        defaultText:
          "Unfortunately one of your interviewers can no longer make the time we agreed for your {roundName} round for {positionTitle}. We're sorry for the change. Please pick a new time below.",
        tokens: ["roundName", "positionTitle"],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Choose a time", tokens: [] },
      {
        slotKey: "privateNote",
        label: "Private-link note",
        defaultText:
          "The page shows these times in your own time zone. This link is private to you and works until {expiresAtFormatted}.",
        tokens: ["expiresAtFormatted"],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: CANDIDATE_SIGN_OFF,
        tokens: ["companyName"],
      },
    ],
  },

  "panelist.interview_scheduled": {
    templateKey: "panelist.interview_scheduled",
    label: "Panellist: interview booked",
    description:
      "Sent to each panellist (with a calendar file) when a candidate books a round by picking a time.",
    subject: {
      defaultText: "Interview booked: {candidateName}, {roundName}",
      tokens: ["candidateName", "roundName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Interview booked", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {panelistName},",
        tokens: ["panelistName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "{candidateName} has booked the {roundName} round for {positionTitle}. You're on the panel. The calendar file is attached.",
        tokens: ["candidateName", "roundName", "positionTitle"],
      },
      {
        slotKey: "ctaLabel",
        label: "Button label",
        defaultText: "Open the interview brief",
        tokens: [],
      },
      {
        slotKey: "footer",
        label: "Can't-attend note",
        defaultText:
          "If you can no longer attend, use \u201cCan't attend\u201d on the brief and the candidate will be offered new times automatically.",
        tokens: [],
      },
    ],
  },

  "panelist.interview_rescheduling": {
    templateKey: "panelist.interview_rescheduling",
    label: "Rescheduling in progress",
    description:
      "Sent to the recruiter and the remaining panellists when a panellist can't attend and the candidate has been offered new times.",
    subject: {
      defaultText: "Rescheduling in progress: {candidateName}, {roundName}",
      tokens: ["candidateName", "roundName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "Rescheduling in progress", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recipientName},",
        tokens: ["recipientName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "The {roundName} round with {candidateName} for {positionTitle} is being rescheduled. The candidate has been sent new times to choose from; you'll get a fresh invite once they pick one.",
        tokens: ["roundName", "candidateName", "positionTitle"],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Open interviews", tokens: [] },
    ],
  },

  "recruiter.scheduling_alert": {
    templateKey: "recruiter.scheduling_alert",
    label: "Recruiter: no common interview slot",
    description:
      "Sent to the requisition's recruiter when no time could be found when the whole panel is free.",
    subject: {
      defaultText: "Action needed: no interview slot for {candidateName} ({roundName})",
      tokens: ["candidateName", "roundName"],
    },
    slots: [
      { slotKey: "heading", label: "Heading", defaultText: "No common interview slot", tokens: [] },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recipientName},",
        tokens: ["recipientName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "We couldn't find a time when the whole panel is free for the {roundName} round with {candidateName} ({positionTitle}). Please widen the panel, ask a panellist to add availability, or schedule a time manually.",
        tokens: ["roundName", "candidateName", "positionTitle"],
      },
      { slotKey: "ctaLabel", label: "Button label", defaultText: "Open interviews", tokens: [] },
    ],
  },

  // PC-14 — pre-joining engagement journey step.
  "candidate.pre_joining_welcome": {
    templateKey: "candidate.pre_joining_welcome",
    label: "Pre-joining: welcome",
    description: "Sent to a candidate when they accept an offer (if pre-joining engagement is on).",
    subject: {
      defaultText: "Welcome to {companyName}, {candidateName}",
      tokens: ["companyName", "candidateName"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "We're glad you're joining us",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "Thank you for accepting our offer for {positionTitle}. We're looking forward to welcoming you on {joiningDate}. Between now and then we'll check in every so often with news from the team and the practical details for your first day.",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-18 — pre-joining welcome guide journey step.
  "candidate.pre_joining_welcome_guide": {
    templateKey: "candidate.pre_joining_welcome_guide",
    label: "Pre-joining: welcome guide",
    description:
      "Sent shortly after the welcome email (if pre-joining engagement is on and a welcome guide is published for the candidate's business unit or the organisation). Links to the guide in the candidate portal. The guide itself is managed under Admin → Welcome content.",
    subject: {
      defaultText: "Get to know your new team at {companyName}",
      tokens: ["companyName", "candidateName"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Meet the team you're joining",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "Before your first day on {joiningDate}, take a few minutes to get to know the team you're joining: who you'll meet, how we work, and what your first week will look like. It's all in your welcome guide.",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "guideCta",
        label: "Guide button label",
        defaultText: "Open your welcome guide",
        tokens: [],
      },
      {
        slotKey: "signInNote",
        label: "Sign-in note",
        defaultText: "You'll be asked to sign in to your candidate account to view it.",
        tokens: [],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-14 — pre-joining engagement journey step.
  "candidate.pre_joining_pulse": {
    templateKey: "candidate.pre_joining_pulse",
    label: "Pre-joining: check-in pulse",
    description:
      "Periodic check-in during the notice period, with the one-question 'still on track?' link.",
    subject: {
      defaultText: "Quick check-in: still on track for {joiningDate}?",
      tokens: ["joiningDate", "companyName", "candidateName"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "A quick check-in",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "We hope your notice period is going smoothly. One quick question, so we can help early if anything has changed:",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "pulseQuestion",
        label: "Check-in question",
        defaultText: "Are you still on track to join on {joiningDate}?",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "pulseCta",
        label: "Check-in button label",
        defaultText: "Answer the check-in (takes 10 seconds)",
        tokens: [],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-14 — pre-joining engagement journey step.
  "candidate.pre_joining_company_update": {
    templateKey: "candidate.pre_joining_company_update",
    label: "Pre-joining: company update",
    description:
      "Sends the next unsent company update (managed under Admin → Pre-joining engagement). The update's own title, body and links are content, not template copy.",
    subject: {
      defaultText: "News from {companyName}: {updateTitle}",
      tokens: ["companyName", "updateTitle", "candidateName"],
    },
    slots: [
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText: "Here's a little news from the team you'll be joining:",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "videoLabel",
        label: "Video link label",
        defaultText: "Watch the video",
        tokens: [],
      },
      {
        slotKey: "linkLabel",
        label: "Link label",
        defaultText: "Read more",
        tokens: [],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-14 — pre-joining engagement journey step.
  "candidate.pre_joining_two_weeks": {
    templateKey: "candidate.pre_joining_two_weeks",
    label: "Pre-joining: two weeks to go",
    description: "Sent 14 days before the joining date, with the check-in link.",
    subject: {
      defaultText: "Two weeks until you join {companyName}",
      tokens: ["companyName", "candidateName", "joiningDate"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Two weeks to go",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "You join us as {positionTitle} in two weeks, on {joiningDate}. We're getting everything ready for you.",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "pulseQuestion",
        label: "Check-in question",
        defaultText: "Are you still on track to join on {joiningDate}?",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "pulseCta",
        label: "Check-in button label",
        defaultText: "Answer the check-in (takes 10 seconds)",
        tokens: [],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-14 — pre-joining engagement journey step.
  "candidate.pre_joining_one_week": {
    templateKey: "candidate.pre_joining_one_week",
    label: "Pre-joining: one week to go",
    description: "Sent 7 days before the joining date with the tenant's first-day information.",
    subject: {
      defaultText: "One week to go: your first day at {companyName}",
      tokens: ["companyName", "candidateName", "joiningDate"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "One week to go",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {candidateName},",
        tokens: ["candidateName"],
      },
      {
        slotKey: "intro",
        label: "Intro paragraph",
        defaultText:
          "You join us on {joiningDate}. Here's what you need to know for your first day:",
        tokens: ["candidateName", "companyName", "positionTitle", "joiningDate"],
      },
      {
        slotKey: "firstDayFallback",
        label: "First-day fallback (when no first-day info is configured)",
        defaultText:
          "Your recruiter will share your reporting time and location before your first day.",
        tokens: [],
      },
      {
        slotKey: "replyNote",
        label: "Reply note",
        defaultText:
          "If anything changes or you have a question, just reply to this email — it reaches your recruiter.",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— The {companyName} team",
        tokens: ["companyName"],
      },
    ],
  },

  // PC-15 — a pre-joining risk signal (the candidate's own words) → recruiter.
  "recruiter.joining_risk_signal": {
    templateKey: "recruiter.joining_risk_signal",
    label: "Pre-joining signal (recruiter)",
    description:
      "Sent to the application's recruiter when a candidate who accepted an offer says something on the platform signal list (another offer, counter-offer, date change, doubt, notice-period issue, withdrawing) or answers a check-in Unsure / No. Carries the candidate's verbatim words.",
    subject: {
      defaultText: "Pre-joining signal: {candidateName} — {signalLabel}",
      tokens: ["candidateName", "signalLabel"],
    },
    slots: [
      {
        slotKey: "heading",
        label: "Heading",
        defaultText: "Pre-joining signal: {signalLabel}",
        tokens: ["recruiterName", "candidateName", "positionTitle", "joiningDate", "signalLabel"],
      },
      {
        slotKey: "greeting",
        label: "Greeting",
        defaultText: "Hi {recruiterName},",
        tokens: ["recruiterName"],
      },
      {
        slotKey: "body",
        label: "Body paragraph",
        defaultText: "{candidateName} ({positionTitle}, joining {joiningDate}) — {signalLabel}.",
        tokens: ["recruiterName", "candidateName", "positionTitle", "joiningDate", "signalLabel"],
      },
      {
        slotKey: "note",
        label: "Note",
        defaultText:
          "This is what the candidate said, not a prediction. Read the full message on the timeline and decide what to do.",
        tokens: [],
      },
      {
        slotKey: "ctaLabel",
        label: "Link label",
        defaultText: "Open the engagement timeline",
        tokens: [],
      },
      {
        slotKey: "signOff",
        label: "Sign-off",
        defaultText: "— HireOps",
        tokens: [],
      },
    ],
  },
};

/**
 * Representative SAMPLE DATA per template — used by previewEmailTemplate (so the
 * admin sees exactly what would send) and by the T1.4 test suite. Not seeded
 * anywhere; purely for rendering a realistic preview.
 */
export const EMAIL_TEMPLATE_SAMPLE_DATA: Record<TemplateKey, Record<string, unknown>> = {
  "candidate.application_received": {
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    companyName: "Your organisation",
    applicationReference: "A1B2C3D4",
  },
  "candidate.stage_advanced": {
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    companyName: "Your organisation",
    newStageLabel: "Panel interview",
  },
  "candidate.application_closed": {
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    companyName: "Your organisation",
    outcome: "not_selected",
  },
  "candidate.offer_extended": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "1 September 2026",
    baseSalaryInrFormatted: "₹42,00,000",
    location: "Bengaluru",
    expiryAtFormatted: "15 August 2026, 6:00 PM IST",
    acceptUrl: "https://portal.example/offer/token",
  },
  "candidate.interview_invitation": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
    interviewWhenFormatted: "Monday, 4 Aug 2026, 3:00 PM IST",
    modeLabel: "Video",
    durationMinutes: 60,
    meetingUrl: "https://meet.example/abc",
    confirmUrl: "https://portal.example/interviews/confirm/token",
  },
  "candidate.ai_assessment_invitation": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    roundName: "Online assessment",
    assessmentUrl: "https://portal.example/interviews/ai/token",
    expiresFormatted: "Mon 4 Aug 2026, 3:00 PM IST",
    timeLimitMinutes: 30,
  },
  "candidate.interview_cancelled": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
  },
  "candidate.account_activation": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    activationUrl: "https://portal.example/candidate/activate/token",
  },
  "candidate.agent_message": {
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    companyName: "Your organisation",
    body: "Hi Priya,\n\nThanks for your patience while we reviewed your application.\n\nBest regards",
    subject: "",
  },
  "recruiter.sla_breach_imminent": {
    recruiterName: "Arjun Mehta",
    applicationCount: 3,
    triageUrl: "https://portal.example/triage",
  },
  "recruiter.sla_ops_alert": {
    headline: "3 applications near SLA breach",
    // A4: the imminent window is per-tenant config
    // (systemSetup.slaImminentWindowHours), so the preview must not name a
    // fixed number of hours — the real bodyLine the SLA scan sends doesn't.
    bodyLine: "Three applications are approaching their stage-SLA threshold.",
    severity: "high",
    actionUrl: "https://portal.example/triage",
    actionLabel: "Open triage",
    reason: "You are configured as an Email Alerts recipient in System Setup.",
  },
  // One null (offer acceptance) on purpose, so the admin's live preview shows
  // what an em-dash figure actually looks like rather than only the happy path.
  "recruiter.report_digest": {
    companyName: "Your organisation",
    periodLabel: "10–16 August 2026",
    cadenceLabel: "weekly",
    hires: 4,
    applications: 187,
    activePipeline: 62,
    offerAcceptanceRatePct: null,
    medianTimeToFillDays: 38.5,
    oldestOpenReqDays: 96.25,
    actionUrl: "https://portal.example/reports",
    reason:
      "You're receiving this because your address is configured to receive report digests (Admin → Report digests).",
  },
  "recruiter.offer_accepted": {
    recruiterName: "Arjun Mehta",
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    acceptedAtFormatted: "2 Aug 2026, 11:00 AM IST",
    joiningDate: "1 September 2026",
    triageUrl: "https://portal.example/triage",
  },
  "recruiter.offer_declined": {
    recruiterName: "Arjun Mehta",
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    declinedAtFormatted: "2 Aug 2026, 11:00 AM IST",
    triageUrl: "https://portal.example/triage",
  },
  "partner.invitation": {
    inviteeName: "Asha Nair",
    partnerOrgName: "TalentBridge Consulting",
    companyName: "Your organisation",
    acceptUrl: "https://partners.example/accept-invite/token",
    expiresAtFormatted: "20 August 2026",
  },
  "partner.submission_received": {
    partnerContactName: "Asha Nair",
    candidateName: "Priya Sharma",
    requisitionTitle: "Plant Accountant",
    companyName: "Your organisation",
    submittedAtFormatted: "13 August 2026",
  },
  "partner.stage_changed": {
    partnerContactName: "Asha Nair",
    candidateName: "Priya Sharma",
    requisitionTitle: "Plant Accountant",
    companyName: "Your organisation",
    stageLabel: "Panel interview",
    changedAtFormatted: "18 August 2026",
    isTerminal: false,
  },
  "partner.claim_expiry_warning": {
    partnerContactName: "Asha Nair",
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    expiresAtFormatted: "20 August 2026",
  },
  "candidate.interview_slot_offer": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
    durationMinutes: 45,
    reason: "initial",
    slotLines: ["Tue 4 Aug, 10:00 (UTC)", "Wed 5 Aug, 14:30 (UTC)", "Thu 6 Aug, 11:00 (UTC)"],
    expiresAtFormatted: "Fri 7 Aug, 10:00 (UTC)",
    pickUrl: "https://portal.example/interviews/pick/token",
  },
  "panelist.interview_scheduled": {
    panelistName: "Asha Nair",
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
    interviewWhenFormatted: "Tue 4 Aug, 10:00 (UTC)",
    modeLabel: "Video",
    durationMinutes: 45,
    meetingUrl: "https://meet.example/abc",
    briefUrl: "https://portal.example/panel/interview-id",
  },
  "panelist.interview_rescheduling": {
    recipientName: "Asha Nair",
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
    detail: "A panellist can no longer attend (travel).",
    actionUrl: "https://portal.example/interviews",
  },
  "recruiter.scheduling_alert": {
    recipientName: "Asha Nair",
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    roundName: "Panel Round 1",
    detail: "Panel: 2 members, 45 minutes, next 14 days.",
    actionUrl: "https://portal.example/interviews",
  },
  "candidate.pre_joining_welcome": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
  },
  "candidate.pre_joining_welcome_guide": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    guideUrl: "https://portal.example/candidate/welcome",
  },
  "candidate.pre_joining_pulse": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    pulseUrl: "https://portal.example/pulse/token",
  },
  "candidate.pre_joining_company_update": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    updateTitle: "Our new Pune office is open",
    updateBody: "The team moved into the new office last week.\n\nHere's a short tour.",
    updateLinkUrl: "https://example.com/news/pune-office",
    updateVideoUrl: null,
  },
  "candidate.pre_joining_two_weeks": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    pulseUrl: "https://portal.example/pulse/token",
  },
  "candidate.pre_joining_one_week": {
    candidateName: "Priya Sharma",
    companyName: "Your organisation",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    firstDayInfo: "Please report to reception at 9:30 AM with a photo ID.",
  },
  "recruiter.joining_risk_signal": {
    recruiterName: "Arjun Mehta",
    candidateName: "Priya Sharma",
    positionTitle: "Plant Accountant",
    joiningDate: "8 February 2027",
    signalLabel: "Mentions a counter-offer",
    sourceLabel: "Reply to an engagement email",
    quote: "my current company has made a counter offer",
    timelineUrl: "https://portal.example/joining-watchlist/app-id",
  },
};
