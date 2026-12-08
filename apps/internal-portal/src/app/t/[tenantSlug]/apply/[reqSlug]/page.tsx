/**
 * Public candidate apply page (CRS-01).
 *
 * Mounted at /t/[tenantSlug]/apply/[reqSlug]. Middleware allowlist
 * (PUBLIC_PREFIXES) lets it through without a Supabase session.
 *
 * Server component does the slug → requisition resolution via the
 * publicProcedure `resolvePublicRequisition` and 404s on any of:
 * tenant missing, requisition missing, requisition not in a
 * publishable state. The form itself is a client component so the
 * resume upload + tRPC mutation can run from the browser.
 */

import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";
import { Badge, Card } from "@/components/ui";
import { CandidateShell } from "@/components/candidate/CandidateShell";
import { createPublicServerTRPCCaller } from "@/lib/trpc-server";
import { ApplyForm } from "./ApplyForm";

// D-09 — a real tab title for a public candidate page.
export async function generateMetadata({
  params,
}: {
  params: { tenantSlug: string; reqSlug: string };
}) {
  try {
    const r = await createPublicServerTRPCCaller().resolvePublicRequisition({
      tenantSlug: params.tenantSlug,
      reqSlug: params.reqSlug,
    });
    return { title: `${r.positionTitle} · ${r.tenantDisplayName}` };
  } catch {
    return { title: "Apply" };
  }
}

export default async function PublicApplyPage({
  params,
  searchParams,
}: {
  params: { tenantSlug: string; reqSlug: string };
  // DEMO-SOURCES — `?src=<channel>` from a tracked apply link or the job feed.
  searchParams?: { src?: string | string[] };
}) {
  const rawSrc = Array.isArray(searchParams?.src) ? searchParams?.src[0] : searchParams?.src;
  const caller = createPublicServerTRPCCaller();
  let resolved;
  try {
    resolved = await caller.resolvePublicRequisition({
      tenantSlug: params.tenantSlug,
      reqSlug: params.reqSlug,
    });
  } catch (err) {
    // BAD_REQUEST = the URL slugs failed regex / length validation in
    // zod. From the candidate's perspective a malformed slug is
    // indistinguishable from a missing one — 404 in both cases.
    if (err instanceof TRPCError && (err.code === "NOT_FOUND" || err.code === "BAD_REQUEST")) {
      notFound();
    }
    throw err;
  }

  return (
    <CandidateShell
      brand={resolved.tenantDisplayName}
      logoUrl={resolved.logoUrl ?? null}
      footer={
        <p className="text-xs text-neutral-500">
          <Link href="/privacy" className="text-brand-600 underline">
            Privacy policy
          </Link>
        </p>
      }
    >
      <header className="flex flex-col gap-2">
        <Badge tone="accent" className="w-fit">
          Now hiring
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight text-neutral-900">
          {resolved.positionTitle}
        </h1>
        {resolved.location ? (
          <p className="text-sm font-medium text-neutral-700">
            {resolved.location}
            {resolved.locationType
              ? ` · ${WORK_MODE[resolved.locationType] ?? resolved.locationType}`
              : ""}
          </p>
        ) : null}
        <p className="text-sm text-neutral-600">
          Apply below. The {resolved.tenantDisplayName} recruiting team will reach out within the
          next few business days if there&rsquo;s a fit.
        </p>
      </header>

      {resolved.jdText ? (
        <Card className="p-5 sm:p-6">
          <h2 className="mb-2 text-base font-semibold text-neutral-900">About the role</h2>
          <JdText text={resolved.jdText} />
        </Card>
      ) : null}

      <Card className="p-5 sm:p-6">
        <ApplyForm
          requisitionId={resolved.requisitionId}
          tenantDisplayName={resolved.tenantDisplayName}
          positionTitle={resolved.positionTitle}
          tenantSlug={params.tenantSlug}
          reqSlug={params.reqSlug}
          screeningPolicy={resolved.screeningPolicy}
          diversityCapture={resolved.diversityCapture}
          trackedSource={rawSrc ?? null}
        />
      </Card>
    </CandidateShell>
  );
}

const WORK_MODE: Record<string, string> = {
  onsite: "Work from office",
  hybrid: "Hybrid",
  remote: "Remote",
};

/**
 * D-08 — render the stored JD (simple markdown: "#" headings, "-" bullets,
 * paragraphs) as plain React text. No HTML is injected, so JD content can't
 * carry markup onto a public page. The first "# Title" line repeats the page
 * heading and is skipped.
 */
function JdText({ text }: { text: string }) {
  const lines = text.split(/\r?\n/);
  const blocks: { kind: "h" | "li" | "p"; text: string }[] = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    if (i === 0 && line.startsWith("# ")) return;
    if (/^#{1,6}\s/.test(line)) blocks.push({ kind: "h", text: line.replace(/^#{1,6}\s+/, "") });
    else if (/^[-*•]\s/.test(line))
      blocks.push({ kind: "li", text: line.replace(/^[-*•]\s+/, "") });
    else blocks.push({ kind: "p", text: line });
  });
  const out: ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul
          key={`ul-${out.length}`}
          className="mb-3 list-disc space-y-1 pl-5 text-sm text-neutral-700"
        >
          {list.map((t, j) => (
            <li key={j}>{t}</li>
          ))}
        </ul>,
      );
      list = [];
    }
  };
  for (const b of blocks) {
    if (b.kind === "li") {
      list.push(b.text);
      continue;
    }
    flush();
    out.push(
      b.kind === "h" ? (
        <h3 key={`h-${out.length}`} className="mb-1 mt-3 text-sm font-semibold text-neutral-900">
          {b.text}
        </h3>
      ) : (
        <p key={`p-${out.length}`} className="mb-2 text-sm text-neutral-700">
          {b.text}
        </p>
      ),
    );
  }
  flush();
  return <div>{out}</div>;
}
