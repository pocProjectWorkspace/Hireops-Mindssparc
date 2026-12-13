import { describe, expect, it } from "vitest";
import { redirectAddressFor, RedirectingEmailProvider, redirectMessage } from "../src/redirect";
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
    expect(out.to).toBe("qa+staff@example.org");
    expect(out.subject).toBe("[To: candidate@example.com] Your interview");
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
    expect(sent[0]?.to).toBe("qa+staff@example.org");
  });
});

describe("redirectAddressFor — candidate vs staff copies (one inbox)", () => {
  it("tags candidate, partner and staff copies", () => {
    expect(redirectAddressFor("hireops.poc@gmail.com", "candidate")).toBe(
      "hireops.poc+candidates@gmail.com",
    );
    expect(redirectAddressFor("hireops.poc@gmail.com", "partner")).toBe(
      "hireops.poc+partners@gmail.com",
    );
    expect(redirectAddressFor("hireops.poc@gmail.com", "panelist")).toBe(
      "hireops.poc+staff@gmail.com",
    );
    expect(redirectAddressFor("hireops.poc@gmail.com", "recruiter")).toBe(
      "hireops.poc+staff@gmail.com",
    );
  });
  it("leaves an address that already has a +tag alone", () => {
    expect(redirectAddressFor("box+qa@x.com", "candidate")).toBe("box+qa@x.com");
  });
});
