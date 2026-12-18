import type { AiAssessmentSkipReason } from "@hireops/api-types";

/** Why a candidate wasn't sent the AI assessment, for a recruiter. */
export function assessmentSkipLabel(reason: AiAssessmentSkipReason | null): string {
  switch (reason) {
    case "not_found":
      return "Not found";
    case "requisition_closed":
      return "The requisition is closed";
    case "not_set_up":
      return "The role has no AI assessment with approved questions. Set it up on the requisition page";
    case "closed":
      return "Application already closed";
    case "past_stage":
      return "Already past this stage";
    case "already_sent":
      return "Already has this round";
    case "below_cutoff":
      return "Below the cut-off";
    case "no_email":
      return "No email address on file";
    default:
      return "Couldn't be sent. Please try again";
  }
}
