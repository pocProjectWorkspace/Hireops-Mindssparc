import type { EmailMessage, EmailProvider, EmailSendResult } from "./types";

/**
 * Pilot / QA mailbox redirect.
 *
 * When EMAIL_REDIRECT_TO is set, every outgoing email is delivered to that
 * one mailbox instead of its real recipient, so pilot testers can read each
 * email the platform sends without any candidate, partner or staff member
 * receiving it. Fake test addresses (example.com and the like) still produce
 * a deliverable email.
 *
 * The intended recipient is kept visible: it is added to the subject and
 * shown in a banner at the top of the body, so a tester can confirm the
 * right person would have been emailed.
 */
export class RedirectingEmailProvider implements EmailProvider {
  readonly provider: EmailProvider["provider"];

  constructor(
    private readonly inner: EmailProvider,
    private readonly redirectTo: string,
  ) {
    this.provider = inner.provider;
  }

  async send(msg: EmailMessage): Promise<EmailSendResult> {
    return this.inner.send(redirectMessage(msg, this.redirectTo));
  }
}

/**
 * The pilot mailbox for this recipient, using plus-addressing so candidate and
 * staff copies land in the SAME inbox but are told apart (To line, filters):
 *   candidate → box+candidates@…, partner → box+partners@…, everyone else
 *   (panellists, recruiters, hiring managers, HR) → box+staff@….
 * An address that already has a "+tag", or no "@", is used as-is.
 */
export function redirectAddressFor(redirectTo: string, recipientType?: string): string {
  const at = redirectTo.lastIndexOf("@");
  if (at <= 0 || redirectTo.slice(0, at).includes("+")) return redirectTo;
  const tag =
    recipientType === "candidate"
      ? "candidates"
      : recipientType === "partner"
        ? "partners"
        : "staff";
  return `${redirectTo.slice(0, at)}+${tag}${redirectTo.slice(at)}`;
}

export function redirectMessage(msg: EmailMessage, redirectTo: string): EmailMessage {
  const intended = msg.to;
  const note = `Pilot copy. In production this email goes to ${intended} (${msg.templateKey}).`;
  const banner =
    `<div style="margin:0 0 16px;padding:10px 14px;border:1px solid #f0c36d;` +
    `background:#fff8e6;border-radius:6px;font:13px/1.5 Arial,sans-serif;color:#5c4400">` +
    `<strong>Pilot copy.</strong> In production this email goes to ` +
    `<strong>${escapeHtml(intended)}</strong> <span style="color:#8a7340">(${escapeHtml(
      msg.templateKey,
    )})</span>.</div>`;
  return {
    ...msg,
    to: redirectAddressFor(redirectTo, msg.recipientType),
    subject: `[To: ${intended}] ${msg.subject}`,
    html: injectBanner(msg.html, banner),
    text: `${note}\n\n${msg.text}`,
  };
}

function injectBanner(html: string, banner: string): string {
  const m = /<body[^>]*>/i.exec(html);
  if (!m) return banner + html;
  const at = m.index + m[0].length;
  return html.slice(0, at) + banner + html.slice(at);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
