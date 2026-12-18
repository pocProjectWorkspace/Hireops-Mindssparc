/** @jsxRuntime automatic @jsxImportSource react */
import {
  Body,
  Container,
  Head,
  Heading,
  Html,
  Link,
  Preview,
  Section,
  Text,
} from "@react-email/components";
import { resolveSlot, type SlotOverrides } from "../slots";

export interface AiAssessmentInvitationProps {
  candidateName: string;
  companyName: string;
  positionTitle: string;
  roundName: string;
  /** The private, signed assessment link. */
  assessmentUrl: string;
  /** Pre-formatted link expiry, in the tenant's time zone. */
  expiresFormatted: string;
  /**
   * AIA-TIMER-1 — minutes the candidate has once they start. Absent / null
   * for an untimed round (and for rows queued before 0141), and then the
   * line is simply not shown.
   */
  timeLimitMinutes?: number | null;
  slots?: SlotOverrides;
}

/**
 * Sent when a recruiter sends an AI assessment. Unlike the interview
 * invitation there is no slot to confirm: one link, taken in the candidate's
 * own time before it expires. Says up front that AI asks the questions and
 * answers are recorded; the full disclosure and consent are on the page itself.
 */
export function AiAssessmentInvitation({
  candidateName,
  companyName,
  positionTitle,
  roundName,
  assessmentUrl,
  expiresFormatted,
  timeLimitMinutes,
  slots,
}: AiAssessmentInvitationProps) {
  const tok = { candidateName, companyName, positionTitle, roundName };
  return (
    <Html>
      <Head />
      <Preview>{`Your ${roundName} for ${positionTitle} at ${companyName}`}</Preview>
      <Body style={body}>
        <Container style={container}>
          <Heading style={h1}>
            {resolveSlot(slots?.heading, tok, <>Your online assessment</>)}
          </Heading>
          <Section>
            <Text style={text}>{resolveSlot(slots?.greeting, tok, <>Hi {candidateName},</>)}</Text>
            <Text style={text}>
              {resolveSlot(
                slots?.intro,
                tok,
                <>
                  You&rsquo;re invited to complete the <strong>{roundName}</strong> for the{" "}
                  <strong>{positionTitle}</strong> role at <strong>{companyName}</strong>.
                  It&rsquo;s a short set of open questions asked by AI software, and you answer by
                  voice or by typing.
                </>,
              )}
            </Text>
            <Text style={text}>
              {resolveSlot(
                slots?.timing,
                tok,
                <>
                  Take it whenever suits you before the link expires. There&rsquo;s no appointment
                  to book.
                </>,
              )}
            </Text>
            <Section style={summaryBox}>
              <Text style={summaryLine}>
                <strong>Link expires:</strong> {expiresFormatted}
              </Text>
              {timeLimitMinutes ? (
                <Text style={summaryLine}>
                  <strong>Time limit:</strong> {timeLimitMinutes} minutes once you start. The timer
                  doesn&rsquo;t pause.
                </Text>
              ) : null}
            </Section>
            <Section style={{ textAlign: "center", margin: "24px 0" }}>
              <Link href={assessmentUrl} style={button}>
                {resolveSlot(slots?.ctaLabel, tok, <>Start assessment</>)}
              </Link>
            </Section>
            <Text style={textMuted}>
              {resolveSlot(
                slots?.privateNote,
                tok,
                <>
                  A person at {companyName} reads every answer and makes the decision. Your answers
                  are recorded, and you&rsquo;ll be asked for permission before you start. This link
                  is private to you, so please don&rsquo;t share it.
                </>,
              )}
            </Text>
            <Text style={textMuted}>
              {resolveSlot(slots?.signOff, tok, <>— The {companyName} recruiting team</>)}
            </Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const body = { backgroundColor: "#f6f8fa", fontFamily: "Inter, Arial, sans-serif" };
const container = { padding: "32px", maxWidth: "560px", margin: "0 auto" };
const h1 = { fontSize: "22px", fontWeight: 600, color: "#0f172a" };
const text = { fontSize: "15px", lineHeight: "22px", color: "#1f2937" };
const textMuted = { fontSize: "13px", color: "#64748b", marginTop: "16px" };
const summaryBox = {
  backgroundColor: "#ffffff",
  border: "1px solid #e2e8f0",
  borderRadius: "8px",
  padding: "16px 20px",
  margin: "16px 0",
};
const summaryLine = { fontSize: "14px", lineHeight: "22px", color: "#1f2937", margin: "4px 0" };
const button = {
  backgroundColor: "#4f46e5",
  color: "#ffffff",
  padding: "12px 28px",
  borderRadius: "6px",
  textDecoration: "none",
  fontWeight: 600,
  display: "inline-block",
};
