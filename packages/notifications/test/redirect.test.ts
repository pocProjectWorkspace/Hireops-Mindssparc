import { describe, expect, it } from "vitest";
import { pilotCopyLabel, RedirectingEmailProvider, redirectMessage } from "../src/redirect";
import type { EmailMessage, EmailProvider, EmailSendResult } from "../src/types";

const msg: EmailMessage = {
  to: "candidate@example.com",
  subject: "Your interview",
  html: "<html><body><p>Hello</p></body></html>",
  text: "Hello",
  templateKey: "candidate.interview_invitation",
  tenantId: "t1",
  outboxId: "o1",
};

describe("redirectMessage", () => {
  it("sends to the redirect mailbox and keeps the intended recipient visible", () => {
    const out = redirectMessage(msg, "qa@example.org");
    expect(out.to).toBe("qa@example.org");
    expect(out.subject).toBe("[Staff · To: candidate@example.com] Your interview");
    expect(out.html).toContain("<body><div");
    expect(out.html).toContain("candidate@example.com");
    expect(out.text.startsWith("Pilot copy.")).toBe(true);
    expect(out.text).toContain("Hello");
  });

  it("escapes the recipient in the HTML banner", () => {
    const out = redirectMessage({ ...msg, to: "<x>@y.z" }, "qa@example.org");
    expect(out.html).toContain("&lt;x&gt;@y.z");
  });

  it("prepends the banner when the HTML has no body tag", () => {
    const out = redirectMessage({ ...msg, html: "<p>Hi</p>" }, "qa@example.org");
    expect(out.html.startsWith("<div")).toBe(true);
  });
});

describe("RedirectingEmailProvider", () => {
  it("passes the redirected message to the inner provider", async () => {
    const sent: EmailMessage[] = [];
    const inner: EmailProvider = {
      provider: "local",
      async send(m: EmailMessage): Promise<EmailSendResult> {
        sent.push(m);
        return { providerMessageId: "id-1" };
      },
    } as EmailProvider;
    const p = new RedirectingEmailProvider(inner, "qa@example.org");
    const res = await p.send(msg);
    expect(res.providerMessageId).toBe("id-1");
    expect(sent[0]?.to).toBe("qa@example.org");
  });
});

describe("pilot copies all go to the exact inbox address", () => {
  it("never plus-tags the address (Resend sandbox rejects it)", () => {
    const out = redirectMessage({ ...msg, recipientType: "candidate" }, "hireops.poc@gmail.com");
    expect(out.to).toBe("hireops.poc@gmail.com");
    expect(out.subject.startsWith("[Candidate · To: candidate@example.com]")).toBe(true);
  });
  it("labels candidate, partner and staff copies", () => {
    expect(pilotCopyLabel("candidate")).toBe("Candidate");
    expect(pilotCopyLabel("partner")).toBe("Partner");
    expect(pilotCopyLabel("panelist")).toBe("Staff");
    expect(pilotCopyLabel("recruiter")).toBe("Staff");
  });
});
