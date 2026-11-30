"use client";

import { useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { trpc } from "@/lib/trpc-client";
import { ViewCvButton } from "@/components/candidate/ResumeViewer";
import { sourceDetailLabel } from "@/lib/source-channels";
import { useApplicationStageLabel } from "@/components/TenantLabelsProvider";

/**
 * DEMO-CV — every CV that has landed on this requisition, newest first, with
 * the channel it came through and a viewer for the file itself. Reads
 * listCandidatesByRequisition (same masking and permissions as the Candidates
 * list); the file is fetched through the PII-logged resume route on demand.
 */

function sourceText(row: {
  source: string | null;
  sourceDetail: string | null;
  partnerOrgName: string | null;
}): string {
  if (row.partnerOrgName) return `Partner · ${row.partnerOrgName}`;
  const base = (row.source ?? "unknown").replace(/_/g, " ");
  return row.sourceDetail ? `${base} · ${sourceDetailLabel(row.sourceDetail)}` : base;
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

export function CvsReceivedPanel({ requisitionId }: { requisitionId: string }) {
  const stageLabel = useApplicationStageLabel();
  const [channel, setChannel] = useState<string>("all");
  const list = trpc.listCandidatesByRequisition.useQuery(
    { requisitionId, sort: "newest", page: { offset: 0, limit: 200 } },
    { retry: false },
  );
  const rows = useMemo(() => list.data?.groups.flatMap((g) => g.rows) ?? [], [list.data]);
  const channels = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) m.set(sourceText(r), (m.get(sourceText(r)) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const shown = channel === "all" ? rows : rows.filter((r) => sourceText(r) === channel);

  if (list.error) return null; // a role that can't list candidates doesn't see the panel

  return (
    <Card>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-neutral-900">
          CVs received{list.data ? ` · ${list.data.totalCandidates}` : ""}
        </h3>
        <span className="text-xs text-neutral-500">Newest first</span>
      </div>

      {channels.length > 1 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setChannel("all")}
            className={`rounded-full border px-2.5 py-0.5 text-xs ${
              channel === "all"
                ? "border-brand-500 bg-brand-50 font-medium text-brand-700"
                : "border-neutral-300 text-neutral-600"
            }`}
          >
            All
          </button>
          {channels.map(([name, n]) => (
            <button
              key={name}
              type="button"
              onClick={() => setChannel(name)}
              className={`rounded-full border px-2.5 py-0.5 text-xs capitalize ${
                channel === name
                  ? "border-brand-500 bg-brand-50 font-medium text-brand-700"
                  : "border-neutral-300 text-neutral-600"
              }`}
            >
              {name} · {n}
            </button>
          ))}
        </div>
      ) : null}

      {list.isLoading ? (
        <p className="mt-3 text-sm text-neutral-500">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="mt-3 text-sm text-neutral-500">No applications yet.</p>
      ) : (
        <ul className="mt-3 max-h-[28rem] divide-y divide-neutral-100 overflow-y-auto">
          {shown.map((r) => (
            <li key={r.applicationId} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <a
                  href={`/triage?candidateId=${r.candidateId}&applicationId=${r.applicationId}`}
                  className="truncate text-sm font-medium text-neutral-900 hover:underline"
                >
                  {r.fullName ?? r.refCode}
                </a>
                <p className="truncate text-xs capitalize text-neutral-500">
                  {sourceText(r)} · {fmtDate(r.appliedAt)} · {stageLabel(r.stage)}
                </p>
              </div>
              {r.hasResume ? (
                <ViewCvButton candidateId={r.candidateId} candidateName={r.fullName ?? r.refCode} />
              ) : (
                <span className="text-xs text-neutral-400">No file</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
