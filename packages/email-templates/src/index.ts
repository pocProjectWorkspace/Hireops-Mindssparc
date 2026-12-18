export * from "./render";
export * from "./catalog";
export { type SlotOverrides } from "./slots";
export {
  ApplicationReceived,
  type ApplicationReceivedProps,
} from "./templates/application-received";
export { StageAdvanced, type StageAdvancedProps } from "./templates/stage-advanced";
export { ApplicationClosed, type ApplicationClosedProps } from "./templates/application-closed";
export { SlaBreachImminent, type SlaBreachImminentProps } from "./templates/sla-breach-imminent";
export { SlaOpsAlert, type SlaOpsAlertProps, type SlaOpsSeverity } from "./templates/sla-ops-alert";
export { ReportDigest, type ReportDigestProps } from "./templates/report-digest";
export { OfferExtended, type OfferExtendedProps } from "./templates/offer-extended";
export {
  InterviewInvitation,
  type InterviewInvitationProps,
} from "./templates/interview-invitation";
export {
  AiAssessmentInvitation,
  type AiAssessmentInvitationProps,
} from "./templates/ai-assessment-invitation";
export { InterviewCancelled, type InterviewCancelledProps } from "./templates/interview-cancelled";
export {
  CandidateAccountActivation,
  type CandidateAccountActivationProps,
} from "./templates/candidate-account-activation";
export {
  OfferAcceptedRecruiter,
  type OfferAcceptedRecruiterProps,
} from "./templates/offer-accepted-recruiter";
export {
  OfferDeclinedRecruiter,
  type OfferDeclinedRecruiterProps,
} from "./templates/offer-declined-recruiter";
export { PartnerInvitation, type PartnerInvitationProps } from "./templates/partner-invitation";
export {
  PartnerSubmissionReceived,
  type PartnerSubmissionReceivedProps,
} from "./templates/partner-submission-received";
export {
  PartnerStageChanged,
  type PartnerStageChangedProps,
} from "./templates/partner-stage-changed";
export {
  PartnerClaimExpiryWarning,
  type PartnerClaimExpiryWarningProps,
} from "./templates/partner-claim-expiry-warning";
export {
  PreJoiningEmail,
  JoiningRiskSignalRecruiter,
  PRE_JOINING_DEFAULT_COPY,
  type PreJoiningEmailProps,
  type PreJoiningVariant,
  type JoiningRiskSignalRecruiterProps,
} from "./templates/pre-joining";
