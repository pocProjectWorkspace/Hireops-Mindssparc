"use client";

import { useEffect, useMemo, useState } from "react";
import type { CandidateListFilter, ListCandidatesByRequisitionOutput } from "@hireops/api-types";
import { trpc } from "@/lib/trpc-client";
import { useDrawerRouting } from "@/lib/use-drawer-routing";
import { Avatar } from "@/components/ui";
import { cn } from "@/components/ui/cn";
import { PageContainer } from "@/components/nav/PageContainer";
import { useScreeningScoreVisible } from "@/components/ScreeningScoreProvider";
import { RowActions } from "@/components/recruiter/CandidatesByRoleList";
import { ScoreValue, StageBadge } from "@/components/recruiter/recruiter-chips";

/**
 * Triage — the recruiter's work queue: only what needs action now, with
 * one-click actions. (Candidates is the full, searchable list of everyone.)
 *
 *   Awaiting decision — an interview round is done and nothing further is booked
 *   Past SLA          — in their stage longer than the stage's SLA
 *   New applications  — not yet reviewed
 *
 * Each row: candidate, candidate ID, Requisition ID + role, stage, AI score,
 * time in stage / past SLA, View · Advance (or Schedule) · Reject.
 */

type QueueKey = "decision" | "sla" | "new";
type Group = ListCandidatesByRequisitionOutput["groups"][number];
// aiScoreExplanation is z.unknown(): required in the schema type, optional in
// the query result — loosen it (same workaround as the Candidates list).
type Row = Omit<Group["rows"][number], "aiScoreExplanation"> & {
  aiScoreExplanation?: unknown;
  requisitionRef?: string;
  roleTitle: string;
};

const QUEUES: { key: QueueKey; label: string; hint: string; filter: CandidateListFilter }[] = [
  {
    key: "decision",
    label: "Awaiting decision",
    hint: "An interview round is done and nothing further is booked. Decide: next round, offer, or reject.",
    filter: { awaitingDecision: true },
  },
  {
    key: "sla",
    label: "Past SLA",
    hint: "In their current stage longer than the stage's SLA.",
    filter: { pastSlaOnly: true },
  },
  {
    key: "new",
    label: "New applications",
    hint: "Applied and not yet reviewed.",
    filter: { stage: "application_received" },
  },
];

const PAGE = 50;

function fmtHours(h: number): string {
  return h < 1 ? "<1h" : h < 48 ? `${Math.round(h)}h` : `${Math.floor(h / 24)}d`;
}

function timing(row: Row): { text: string; late: boolean } {
  const hours = (Date.now() - new Date(row.stageEnteredAt).getTime()) / 3_600_000;
  if (row.slaHours != null && hours > row.slaHours) {
    return {
      text: `${fmtHours(hours - row.slaHours)} past the ${fmtHours(row.slaHours)} SLA`,
      late: true,
    };
  }
  return { text: `${fmtHours(hours)} in stage`, late: false };
}

export function TriageQueue({
  initialCounts,
  requisitionOptions,
}: {
  initialCounts: Record<QueueKey, number>;
  requisitionOptions: { id: string; label: string }[];
}) {
  const scoreVisible = useScreeningScoreVisible();
  const { open, candidateId } = useDrawerRouting();
  const [queue, setQueue] = useState<QueueKey>(
    initialCounts.decision > 0 ? "decision" : initialCounts.sla > 0 ? "sla" : "new",
  );
  const [requisitionId, setRequisitionId] = useState("");
  const [search, setSearch] = useState("");
  const [dSearch, setDSearch] = useState("");
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setDSearch(search.trim()), 300);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => setOffset(0), [queue, requisitionId, dSearch]);

  const scope: CandidateListFilter = {
    ...(requisitionId ? { requisitionId } : {}),
    ...(dSearch ? { search: dSearch } : {}),
  };
  const active = QUEUES.find((q) => q.key === queue) ?? QUEUES[0]!;

  // Counts for every tab under the current requisition / search scope.
  const counts = trpc.useQueries((t) =>
    QUEUES.map((q) =>
      t.listCandidatesByRequisition({ ...q.filter, ...scope, page: { offset: 0, limit: 1 } }),
    ),
  );
  const list = trpc.listCandidatesByRequisition.useQuery(
    {
      ...active.filter,
      ...scope,
      sort: scoreVisible ? "ai_score" : "evidence",
      page: { offset, limit: PAGE },
    },
    { placeholderData: (prev) => prev },
  );

  const rows: Row[] = useMemo(
    () =>
      (list.data?.groups ?? []).flatMap((g) =>
        g.rows.map((r) => ({ ...r, requisitionRef: g.requisitionRef, roleTitle: g.roleTitle })),
      ),
    [list.data],
  );
  const total = list.data?.page.total ?? 0;

  return (
    <PageContainer className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Work queues">
        {QUEUES.map((q, i) => {
          const n = counts[i]?.data?.page.total ?? initialCounts[q.key];
          return (
            <button
              key={q.key}
              type="button"
              role="tab"
              aria-selected={queue === q.key}
              onClick={() => setQueue(q.key)}
              className={cn(
                "flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium",
                queue === q.key
                  ? "border-brand-600 bg-brand-600 text-white"
                  : "border-neutral-300 bg-white text-neutral-700 hover:border-brand-400",
              )}
            >
              {q.label}
              <span
                className={cn(
                  "rounded-full px-2 text-xs tabular-nums",
                  queue === q.key ? "bg-white/20" : "bg-neutral-100 text-neutral-600",
                )}
              >
                {n.toLocaleString("en-IN")}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-sm text-neutral-600">{active.hint}</p>

      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.currentTarget.value)}
          placeholder="Search by name, candidate ID or requisition ID…"
          aria-label="Search the queue"
          className="h-9 min-w-64 flex-1 rounded-button border border-neutral-300 bg-white px-3 text-sm"
        />
        <select
          aria-label="Filter by requisition"
          value={requisitionId}
          onChange={(e) => setRequisitionId(e.currentTarget.value)}
          className="h-9 rounded-button border border-neutral-300 bg-white px-2 text-sm"
        >
          <option value="">All requisitions</option>
          {requisitionOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-card border border-neutral-200 bg-white">
        {list.isLoading ? (
          <p className="p-6 text-sm text-neutral-500">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-6 text-sm text-neutral-500">Nothing in this queue. 🎉</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase tracking-wide text-neutral-500">
              <tr>
                <th className="px-4 py-2.5">Candidate</th>
                <th className="px-4 py-2.5">Requisition</th>
                <th className="px-4 py-2.5">Stage</th>
                {scoreVisible ? <th className="px-4 py-2.5">AI score</th> : null}
                <th className="px-4 py-2.5">Waiting</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const name = r.fullName ?? "(no name on file)";
                const t = timing(r);
                const openRow = () =>
                  open({ candidateId: r.candidateId, applicationId: r.applicationId });
                return (
                  <tr
                    key={r.applicationId}
                    className={cn(
                      "border-t border-neutral-100",
                      candidateId === r.candidateId && "bg-brand-50",
                    )}
                  >
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={openRow}
                        className="flex items-center gap-2.5 text-left"
                      >
                        <Avatar name={name} seed={r.candidateId} size="sm" />
                        <span className="min-w-0">
                          <span className="block truncate font-medium text-neutral-900">
                            {name}
                          </span>
                          <span className="block font-mono text-xs text-neutral-500">
                            {r.refCode}
                          </span>
                        </span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
                      {r.requisitionRef ? (
                        <span className="block font-mono text-xs text-neutral-500">
                          {r.requisitionRef}
                        </span>
                      ) : null}
                      <span className="text-neutral-800">{r.roleTitle}</span>
                    </td>
                    <td className="px-4 py-2.5">
                      <StageBadge stage={r.stage} />
                    </td>
                    {scoreVisible ? (
                      <td className="px-4 py-2.5">
                        <ScoreValue score={r.aiScore ?? null} />
                      </td>
                    ) : null}
                    <td
                      className={cn(
                        "px-4 py-2.5 text-xs tabular-nums",
                        t.late ? "font-medium text-status-error-700" : "text-neutral-600",
                      )}
                    >
                      {t.text}
                    </td>
                    <td className="px-4 py-2.5">
                      <RowActions
                        row={r}
                        onOpen={openRow}
                        onSchedule={() =>
                          open({
                            candidateId: r.candidateId,
                            applicationId: r.applicationId,
                            schedule: true,
                          })
                        }
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {total > PAGE ? (
        <div className="flex items-center justify-end gap-2 text-sm text-neutral-600">
          <span>
            {offset + 1}–{Math.min(offset + PAGE, total)} of {total.toLocaleString("en-IN")}
          </span>
          <button
            type="button"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
            className="rounded-button border border-neutral-300 px-3 py-1 disabled:opacity-40"
          >
            Previous
          </button>
          <button
            type="button"
            disabled={offset + PAGE >= total}
            onClick={() => setOffset(offset + PAGE)}
            className="rounded-button border border-neutral-300 px-3 py-1 disabled:opacity-40"
          >
            Next
          </button>
        </div>
      ) : null}
    </PageContainer>
  );
}
