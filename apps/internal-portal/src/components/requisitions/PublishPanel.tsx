"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { trpc } from "@/lib/trpc-client";
import { selectedBoards, TRACKED_CHANNELS, type TrackedChannel } from "@/lib/source-channels";

/**
 * DEMO-SOURCES — "Publish" panel on a posted requisition: where the JD goes and
 * how each channel's applications come back attributed.
 *
 *   - The career-site apply page (live as soon as the role is posted).
 *   - One TRACKED apply link per job board the tenant selected on
 *     /admin/sources, plus WhatsApp and referral links. A recruiter pastes the
 *     link into the board's posting (or shares it); every application through
 *     it lands with source = the channel's category and source_detail = its key.
 *   - The XML job feed URL for feed-capable boards (Indeed / Naukri / LinkedIn
 *     style), which lists every open public role of the tenant.
 *
 * Posting through a board's own API is a per-board rollout item; the panel
 * says so rather than implying a live integration.
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/trpc$/, "") ??
  "http://localhost:3001";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function LinkRow({ label, sub, url }: { label: string; sub?: string; url: string }) {
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="w-40 shrink-0">
        <p className="text-sm font-medium text-neutral-900">{label}</p>
        {sub ? <p className="text-xs text-neutral-500">{sub}</p> : null}
      </div>
      <code
        className="min-w-0 flex-1 truncate rounded bg-neutral-100 px-2 py-1 text-xs text-neutral-700"
        title={url}
      >
        {url}
      </code>
      <CopyButton text={url} />
    </li>
  );
}

export function PublishPanel({
  tenantSlug,
  publicSlug,
  roleTitle,
}: {
  tenantSlug: string;
  publicSlug: string;
  roleTitle: string;
}) {
  // Read-only use of the source registry; a role that can't read it still sees
  // the career link and the default boards.
  const sources = trpc.listTenantSources.useQuery(undefined, { retry: false });
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const applyUrl = `${origin}/t/${tenantSlug}/apply/${publicSlug}`;

  const { boards, extras } = useMemo(() => {
    const rows = sources.data?.rows ?? [];
    const enabled = new Map(rows.filter((r) => r.enabled).map((r) => [r.sourceEnum, r]));
    const jobBoardRow = enabled.get("job_board");
    let chosen: TrackedChannel[] = jobBoardRow ? selectedBoards(jobBoardRow.config) : [];
    if (chosen.length === 0) {
      chosen = TRACKED_CHANNELS.filter((c) => ["naukri", "linkedin", "indeed"].includes(c.key));
    }
    const extra = TRACKED_CHANNELS.filter(
      (c) =>
        (c.source === "whatsapp" && (enabled.size === 0 || enabled.has("whatsapp"))) ||
        (c.source === "referral" && (enabled.size === 0 || enabled.has("referral"))),
    );
    return { boards: chosen, extras: extra };
  }, [sources.data]);

  const feedUrl = `${API_BASE}/api/job-feeds/${tenantSlug}.xml`;
  const whatsappShare = `https://wa.me/?text=${encodeURIComponent(
    `We're hiring: ${roleTitle}. Apply here: ${applyUrl}?src=whatsapp`,
  )}`;

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-900">Publish to sources</h3>
        <a href="/admin/sources" className="text-xs font-medium text-brand-700 hover:underline">
          Configure channels
        </a>
      </div>
      <p className="mt-1 text-sm text-neutral-600">
        Paste a tracked link into each posting or share it. Every application that comes through it
        is tagged with that channel, so you can see where each CV came from.
      </p>

      <ul className="mt-3 divide-y divide-neutral-100">
        <LinkRow label="Career site" sub="Live" url={applyUrl} />
        {sources.isLoading ? (
          <li className="py-2 text-xs text-neutral-500">Loading configured channels…</li>
        ) : null}
        {(sources.isLoading ? [] : boards).map((b) => (
          <LinkRow key={b.key} label={b.label} sub="Job board" url={`${applyUrl}?src=${b.key}`} />
        ))}
        {(sources.isLoading ? [] : extras).map((c) => (
          <LinkRow
            key={c.key}
            label={c.label}
            sub={c.source === "referral" ? "Share with employees" : "Share with candidates"}
            url={`${applyUrl}?src=${c.key}`}
          />
        ))}
      </ul>

      <div className="mt-4 flex flex-wrap gap-2">
        <a
          href={whatsappShare}
          target="_blank"
          rel="noreferrer"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Share on WhatsApp
        </a>
        <a
          href={`${applyUrl}?src=${boards[0]?.key ?? "naukri"}`}
          target="_blank"
          rel="noreferrer"
          className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Preview apply page
        </a>
      </div>

      <div className="mt-5 border-t border-neutral-200 pt-4">
        <p className="text-sm font-semibold text-neutral-900">Job feed</p>
        <p className="mt-1 text-xs text-neutral-500">
          Boards that accept a feed (Indeed, Naukri, LinkedIn, foundit) can pull every open role
          from this URL. Add <code>?board=&lt;name&gt;</code> so the board&apos;s applications are
          tagged.
        </p>
        <ul className="mt-2">
          <LinkRow label="XML feed" sub="All open roles" url={feedUrl} />
        </ul>
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Posting directly through a board&apos;s own API (Naukri RMS, LinkedIn Job Posting) is set
          up per board during rollout. Until then, use the tracked links or the feed.
        </p>
      </div>
    </Card>
  );
}
