import { render } from "@react-email/render";
import type { TemplateKey, EmailAttachment } from "@hireops/notifications";
import { buildInterviewIcs } from "./ics";
import { interpolateSlot, type EmailTemplateOverrides } from "./catalog";
import type { SlotOverrides } from "./slots";
import {
  ApplicationReceived,
  type ApplicationReceivedProps,
} from "./templates/application-received";
import { StageAdvanced, type StageAdvancedProps } from "./templates/stage-advanced";
import { ApplicationClosed, type ApplicationClosedProps } from "./templates/application-closed";
import { SlaBreachImminent, type SlaBreachImminentProps } from "./templates/sla-breach-imminent";
import { SlaOpsAlert, type SlaOpsAlertProps } from "./templates/sla-ops-alert";
import { ReportDigest, type ReportDigestProps } from "./templates/report-digest";
import { OfferExtended, type OfferExtendedProps } from "./templates/offer-extended";
import {
  InterviewInvitation,
  type InterviewInvitationProps,
} from "./templates/interview-invitation";
import {
  AiAssessmentInvitation,
  type AiAssessmentInvitationProps,
} from "./templates/ai-assessment-invitation";
import { InterviewCancelled, type InterviewCancelledProps } from "./templates/interview-cancelled";
import {
  CandidateAccountActivation,
  type CandidateAccountActivationProps,
} from "./templates/candidate-account-activation";
import {
  OfferAcceptedRecruiter,
  type OfferAcceptedRecruiterProps,
} from "./templates/offer-accepted-recruiter";
import {
  OfferDeclinedRecruiter,
  type OfferDeclinedRecruiterProps,
} from "./templates/offer-declined-recruiter";
import { AgentMessage, type AgentMessageProps } from "./templates/agent-message";
import { InterviewSlotOffer, type InterviewSlotOfferProps } from "./templates/interview-slot-offer";
import {
  PanelistInterviewScheduled,
  type PanelistInterviewScheduledProps,
} from "./templates/panelist-interview-scheduled";
import {
  PanelistInterviewRescheduling,
  RecruiterSchedulingAlert,
  type SchedulingNoticeProps,
} from "./templates/scheduling-notice";
import {
  PreJoiningEmail,
  JoiningRiskSignalRecruiter,
  PRE_JOINING_DEFAULT_COPY,
  type PreJoiningEmailProps,
  type PreJoiningVariant,
  type JoiningRiskSignalRecruiterProps,
} from "./templates/pre-joining";
import { PartnerInvitation, type PartnerInvitationProps } from "./templates/partner-invitation";
import {
  PartnerSubmissionReceived,
  type PartnerSubmissionReceivedProps,
} from "./templates/partner-submission-received";
import {
  PartnerStageChanged,
  type PartnerStageChangedProps,
} from "./templates/partner-stage-changed";
import {
  PartnerClaimExpiryWarning,
  type PartnerClaimExpiryWarningProps,
} from "./templates/partner-claim-expiry-warning";

/**
 * Template registry — single switch the worker calls to turn a
 * (templateKey, templateData) pair into (subject, html, text). New
 * templates: add the import, the literal in @hireops/notifications'
 * TemplateKey union, and a case here.
 *
 * Subject lines are owned by the registry, not the caller — keeps
 * copy editable in one place.
 *
 * TENANT COPY OVERRIDES (T1.4 / G09): the optional third arg carries a tenant's
 * subject + named-slot overrides (loaded by the dispatcher from
 * tenant_email_template_overrides). When present, the override subject is
 * token-interpolated against the template's data and the slot overrides are
 * passed as the template's `slots` prop; when ABSENT (undefined), every case
 * emits exactly the code-owned defaults — the render is byte-identical to a
 * tenant with no override row. Only the subject + the named text slots in
 * EMAIL_TEMPLATE_CATALOG are overridable; layout, styles, and DATA bindings
 * stay code-owned (there is deliberately no raw-HTML editor).
 *
 * REQUIRED for every new template `.tsx`: start the file with the pragma
 *   /** @jsxRuntime automatic @jsxImportSource react *\/
 * The worker consumes these files' SOURCE through `tsx`, which applies a
 * tsconfig's `jsx` setting only to files inside that tsconfig's `include`
 * scope and falls back to the CLASSIC `React.createElement` transform for
 * everything else — including this cross-package directory. Classic emit
 * needs a `React` global that isn't there, so the render throws
 * "React is not defined" at runtime (dev/demo email send), invisible to
 * typecheck. The per-file pragma forces the automatic runtime regardless
 * of who transforms the file; `react/jsx-runtime` resolves via this
 * package's own `react` dependency. Omit it and the template compiles but
 * fails the moment the worker tries to send it.
 */

export interface RenderedTemplate {
  subject: string;
  html: string;
  text: string;
  /** Optional file attachments (A13 — the interview .ics). The dispatcher
   * forwards these to the EmailProvider. */
  attachments?: EmailAttachment[];
}

/** Resolve the subject line: interpolate the tenant override against the
 * template's tokens when present, else fall back to the code-owned default. */
function resolveSubject(
  override: string | undefined,
  tokens: Record<string, string>,
  fallback: string,
): string {
  return override ? interpolateSlot(override, tokens) : fallback;
}

/** PC-14 — TemplateKey → pre-joining variant. */
const PRE_JOINING_VARIANT_BY_KEY: Partial<Record<TemplateKey, PreJoiningVariant>> = {
  "candidate.pre_joining_welcome": "welcome",
  "candidate.pre_joining_welcome_guide": "welcome_guide",
  "candidate.pre_joining_pulse": "pulse",
  "candidate.pre_joining_company_update": "company_update",
  "candidate.pre_joining_two_weeks": "two_weeks",
  "candidate.pre_joining_one_week": "one_week",
};

/** PC-14 — default subject per pre-joining step (mirrors the catalog). */
export const PRE_JOINING_SUBJECTS: Record<PreJoiningVariant, string> = {
  welcome: "Welcome to {companyName}, {candidateName}",
  welcome_guide: "Get to know your new team at {companyName}",
  pulse: "Quick check-in: still on track for {joiningDate}?",
  company_update: "News from {companyName}: {updateTitle}",
  two_weeks: "Two weeks until you join {companyName}",
  one_week: "One week to go: your first day at {companyName}",
};

async function renderPreJoining(
  key: TemplateKey,
  data: Record<string, unknown>,
  overrides?: EmailTemplateOverrides,
): Promise<RenderedTemplate> {
  const variant = PRE_JOINING_VARIANT_BY_KEY[key];
  if (!variant) throw new Error(`not a pre-joining key: ${key}`);
  const props = { ...(data as unknown as PreJoiningEmailProps), variant };
  const element = PreJoiningEmail({ ...props, slots: overrides?.slots });
  const tokens = {
    candidateName: props.candidateName,
    companyName: props.companyName,
    positionTitle: props.positionTitle,
    joiningDate: props.joiningDate,
    updateTitle: props.updateTitle ?? PRE_JOINING_DEFAULT_COPY.company_update.preview,
  };
  return {
    subject: resolveSubject(
      overrides?.subject,
      tokens,
      interpolateSlot(PRE_JOINING_SUBJECTS[variant], tokens),
    ),
    html: await render(element),
    text: await render(element, { plainText: true }),
  };
}

/**
 * Templates say "the {roundName} round", so a round already named
 * "Hiring Manager Round" read "Hiring Manager Round round". Drop a trailing
 * "round" from the name before it reaches any template.
 */
export function roundNameForSentence(name: string): string {
  const trimmed = name
    .trim()
    .replace(/\s+round$/i, "")
    .trim();
  return trimmed.length > 0 ? trimmed : name;
}

export async function renderTemplate(
  key: TemplateKey,
  rawData: Record<string, unknown>,
  overrides?: EmailTemplateOverrides,
): Promise<RenderedTemplate> {
  const data =
    typeof rawData.roundName === "string"
      ? { ...rawData, roundName: roundNameForSentence(rawData.roundName) }
      : rawData;
  const slots: SlotOverrides | undefined = overrides?.slots;
  switch (key) {
    case "candidate.application_received": {
      const props = data as unknown as ApplicationReceivedProps;
      const element = ApplicationReceived({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { positionTitle: props.positionTitle },
          `We received your application for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.stage_advanced": {
      const props = data as unknown as StageAdvancedProps;
      const element = StageAdvanced({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { positionTitle: props.positionTitle },
          `Update on your application: ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.application_closed": {
      const props = data as unknown as ApplicationClosedProps;
      const element = ApplicationClosed({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { positionTitle: props.positionTitle },
          `An update on your application: ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.offer_extended": {
      const props = data as unknown as OfferExtendedProps;
      const element = OfferExtended({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { positionTitle: props.positionTitle, companyName: props.companyName },
          `Your offer of employment: ${props.positionTitle} at ${props.companyName}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.interview_invitation": {
      const props = data as unknown as InterviewInvitationProps;
      const element = InterviewInvitation({ ...props, slots });
      // A13 honest slice — attach a REAL generated .ics when we have a concrete
      // start instant. A TBC interview gets no calendar file (we don't invent a
      // time). No third-party API, no fake sync.
      const ics =
        props.interviewStartIso && props.interviewId
          ? buildInterviewIcs({
              interviewId: props.interviewId,
              candidateName: props.candidateName,
              companyName: props.companyName,
              positionTitle: props.positionTitle,
              roundName: props.roundName,
              interviewStartIso: props.interviewStartIso,
              durationMinutes: props.durationMinutes,
              modeLabel: props.modeLabel,
              meetingUrl: props.meetingUrl,
              confirmUrl: props.confirmUrl,
            })
          : null;
      return {
        subject: resolveSubject(
          overrides?.subject,
          { roundName: props.roundName, positionTitle: props.positionTitle },
          `Interview invitation: ${props.roundName} for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
        ...(ics ? { attachments: [ics] } : {}),
      };
    }
    case "candidate.ai_assessment_invitation": {
      const props = data as unknown as AiAssessmentInvitationProps;
      const element = AiAssessmentInvitation({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { roundName: props.roundName, positionTitle: props.positionTitle },
          `Your ${props.roundName} for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.interview_cancelled": {
      const props = data as unknown as InterviewCancelledProps;
      const element = InterviewCancelled({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { roundName: props.roundName, positionTitle: props.positionTitle },
          `Your ${props.roundName} interview for ${props.positionTitle} has been cancelled`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.account_activation": {
      const props = data as unknown as CandidateAccountActivationProps;
      const element = CandidateAccountActivation({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { companyName: props.companyName },
          `Activate your ${props.companyName} candidate account`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.agent_message": {
      // The only template whose subject is caller-owned: the body is an
      // agent draft that a recruiter approved, and the subject was
      // approved alongside it. Fall back to the registry-style subject
      // if templateData somehow lacks one, so a missing field degrades
      // to a sane email rather than an empty subject line.
      const props = data as unknown as AgentMessageProps & { subject?: unknown };
      const element = AgentMessage({ ...props, slots });
      // The approved subject wins. When the draft carries none, the tenant's
      // subject override (if any) is the fallback, else the registry default.
      const approvedSubject =
        typeof props.subject === "string" && props.subject.trim().length > 0
          ? props.subject
          : resolveSubject(
              overrides?.subject,
              { positionTitle: props.positionTitle },
              `Update on your application: ${props.positionTitle}`,
            );
      return {
        subject: approvedSubject,
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.sla_breach_imminent": {
      const props = data as unknown as SlaBreachImminentProps;
      const element = SlaBreachImminent({ ...props, slots });
      const noun = props.applicationCount === 1 ? "application" : "applications";
      return {
        subject: resolveSubject(
          overrides?.subject,
          { applicationCount: String(props.applicationCount), noun },
          `Heads up: ${props.applicationCount} ${noun} near SLA breach`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.sla_ops_alert": {
      // Operational alert to an admin-configured recipient (Email Alerts
      // recipient or Escalation Rule recipient). Subject is the worker-
      // composed headline, prefixed with severity when the escalation
      // rule carried one.
      const props = data as unknown as SlaOpsAlertProps;
      const element = SlaOpsAlert(props);
      const subject = props.severity
        ? `[${props.severity.toUpperCase()}] ${props.headline}`
        : props.headline;
      return {
        subject,
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.report_digest": {
      // R1.5a — the scheduled board-pack digest. Subject carries the period so
      // a mailbox holding several of these can tell them apart at a glance
      // without opening any of them.
      const props = data as unknown as ReportDigestProps;
      const element = ReportDigest({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          {
            companyName: props.companyName,
            periodLabel: props.periodLabel,
            cadenceLabel: props.cadenceLabel,
          },
          `${props.companyName} hiring digest — ${props.periodLabel}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.offer_accepted": {
      const props = data as unknown as OfferAcceptedRecruiterProps;
      const element = OfferAcceptedRecruiter({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, positionTitle: props.positionTitle },
          `Offer accepted: ${props.candidateName} for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.offer_declined": {
      const props = data as unknown as OfferDeclinedRecruiterProps;
      const element = OfferDeclinedRecruiter({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, positionTitle: props.positionTitle },
          `Offer declined: ${props.candidateName} for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "partner.invitation": {
      const props = data as unknown as PartnerInvitationProps;
      const element = PartnerInvitation({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { companyName: props.companyName, partnerOrgName: props.partnerOrgName },
          `You're invited to ${props.companyName}'s partner portal`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "partner.submission_received": {
      const props = data as unknown as PartnerSubmissionReceivedProps;
      const element = PartnerSubmissionReceived({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          {
            candidateName: props.candidateName,
            requisitionTitle: props.requisitionTitle,
            companyName: props.companyName,
          },
          `Submission received: ${props.candidateName} for ${props.requisitionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "partner.stage_changed": {
      const props = data as unknown as PartnerStageChangedProps;
      const element = PartnerStageChanged({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          {
            candidateName: props.candidateName,
            stageLabel: props.stageLabel,
            requisitionTitle: props.requisitionTitle,
            companyName: props.companyName,
          },
          `${props.candidateName} — ${props.stageLabel}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "partner.claim_expiry_warning": {
      const props = data as unknown as PartnerClaimExpiryWarningProps;
      const element = PartnerClaimExpiryWarning({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          {
            candidateName: props.candidateName,
            expiresAtFormatted: props.expiresAtFormatted,
            companyName: props.companyName,
          },
          `Your claim on ${props.candidateName} expires on ${props.expiresAtFormatted}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.interview_slot_offer": {
      const props = data as unknown as InterviewSlotOfferProps;
      const element = InterviewSlotOffer({ ...props, slotLines: props.slotLines ?? [], slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { roundName: props.roundName, positionTitle: props.positionTitle },
          `Choose a time: ${props.roundName} for ${props.positionTitle}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "panelist.interview_scheduled": {
      const props = data as unknown as PanelistInterviewScheduledProps;
      const element = PanelistInterviewScheduled({ ...props, slots });
      // PC-9 — the panellist gets a REAL .ics too (same UID as the candidate's:
      // it is the same event).
      const ics =
        props.interviewStartIso && props.interviewId
          ? buildInterviewIcs({
              interviewId: props.interviewId,
              candidateName: props.candidateName,
              companyName: props.companyName,
              positionTitle: props.positionTitle,
              roundName: props.roundName,
              interviewStartIso: props.interviewStartIso,
              durationMinutes: props.durationMinutes,
              modeLabel: props.modeLabel,
              meetingUrl: props.meetingUrl,
              confirmUrl: "",
              audience: "panelist",
              briefUrl: props.briefUrl,
            })
          : null;
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, roundName: props.roundName },
          `Interview booked: ${props.candidateName}, ${props.roundName}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
        ...(ics ? { attachments: [ics] } : {}),
      };
    }
    case "panelist.interview_rescheduling": {
      const props = data as unknown as SchedulingNoticeProps;
      const element = PanelistInterviewRescheduling({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, roundName: props.roundName },
          `Rescheduling in progress: ${props.candidateName}, ${props.roundName}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "recruiter.scheduling_alert": {
      const props = data as unknown as SchedulingNoticeProps;
      const element = RecruiterSchedulingAlert({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, roundName: props.roundName },
          `Action needed: no interview slot for ${props.candidateName} (${props.roundName})`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    case "candidate.pre_joining_welcome":
    case "candidate.pre_joining_welcome_guide":
    case "candidate.pre_joining_pulse":
    case "candidate.pre_joining_company_update":
    case "candidate.pre_joining_two_weeks":
    case "candidate.pre_joining_one_week":
      return renderPreJoining(key, data, overrides);
    case "recruiter.joining_risk_signal": {
      const props = data as unknown as JoiningRiskSignalRecruiterProps;
      const element = JoiningRiskSignalRecruiter({ ...props, slots });
      return {
        subject: resolveSubject(
          overrides?.subject,
          { candidateName: props.candidateName, signalLabel: props.signalLabel },
          `Pre-joining signal: ${props.candidateName} — ${props.signalLabel}`,
        ),
        html: await render(element),
        text: await render(element, { plainText: true }),
      };
    }
    default: {
      // Exhaustiveness guard — adding a TemplateKey without a case fails here.
      const _exhaustive: never = key;
      void _exhaustive;
      throw new Error(`No template registered for key=${key as string}`);
    }
  }
}
