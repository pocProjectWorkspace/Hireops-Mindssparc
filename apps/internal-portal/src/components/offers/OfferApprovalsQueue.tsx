"use client";

import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@hireops/ui";
import { Card, EmptyState } from "@/components/ui";
import { trpc, handleTRPCError } from "@/lib/trpc-client";

const lakh = (paise: number | null) =>
  paise == null ? "—" : `₹${(paise / 100 / 100_000).toFixed(2).replace(/\.?0+$/, "")} L`;

export function OfferApprovalsQueue() {
  const queryClient = useQueryClient();
  const list = trpc.listOfferApprovals.useQuery({}, { refetchOnWindowFocus: true });
  const [reason, setReason] = useState<Record<string, string>>({});
  const [done, setDone] = useState<Record<string, string>>({});
  const decide = trpc.decideOfferApproval.useMutation({
    onSuccess: (r) => {
      setDone((d) => ({
        ...d,
        [r.approvalRequestId]: r.decision === "approve" ? "Approved" : "Rejected",
      }));
      void queryClient.invalidateQueries({ queryKey: [["listOfferApprovals"]] });
      void queryClient.invalidateQueries({ queryKey: [["listCompDesk"]] });
    },
    onError: (err) => handleTRPCError(err),
  });

  if (list.isLoading) return <p className="text-sm text-neutral-500">Loading…</p>;
  if (list.error)
    return (
      <p className="text-sm text-status-error-700">
        Couldn&apos;t load the queue: {list.error.message}
      </p>
    );
  const rows = list.data?.rows ?? [];
  if (rows.length === 0 && Object.keys(done).length === 0) {
    return (
      <EmptyState
        title="No offers waiting for you"
        hint="An offer above its comp band appears here when HR ops sends it for approval."
      />
    );
  }

  return (
    <div className="space-y-3">
      {Object.entries(done).map(([id, what]) => (
        <p key={id} className="text-sm font-medium text-status-positive-700">
          {what}. The recruiter can now see it on the candidate&apos;s offer.
        </p>
      ))}
      {rows.map((r) => {
        const why = reason[r.approvalRequestId] ?? "";
        return (
          <Card key={r.approvalRequestId} className="p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-neutral-900">{r.candidateName}</p>
                <p className="text-xs text-neutral-500">{r.roleTitle}</p>
              </div>
              <p className="text-sm text-neutral-800">
                Offer <span className="font-semibold">{lakh(r.baseInrPaise)}</span> · band max{" "}
                {lakh(r.bandMaxPaise)}
                {r.overBandPct != null ? (
                  <span className="ml-2 font-semibold text-status-warning-800">
                    {r.overBandPct > 0 ? `+${r.overBandPct}% over band` : "within band"}
                  </span>
                ) : null}
              </p>
            </div>
            <p className="mt-1 text-xs text-neutral-500">
              Requested{" "}
              {new Date(r.requestedAt).toLocaleString("en-IN", {
                day: "numeric",
                month: "short",
                hour: "numeric",
                minute: "2-digit",
              })}{" "}
              ·{" "}
              <a className="text-brand-700 underline" href={`/comp-offers`}>
                open on the comp desk
              </a>
            </p>
            <label className="mt-3 block text-xs text-neutral-600">
              Reason (required to reject)
              <input
                type="text"
                value={why}
                maxLength={500}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  setReason((x) => ({ ...x, [r.approvalRequestId]: v }));
                }}
                className="mt-1 block w-full rounded-md border border-neutral-300 px-2 py-1.5 text-sm"
                placeholder="e.g. Approved as a retention-risk hire; or: Re-offer within band"
              />
            </label>
            <div className="mt-3 flex gap-2">
              <Button
                size="sm"
                disabled={decide.isPending}
                onClick={() =>
                  decide.mutate({
                    approvalRequestId: r.approvalRequestId,
                    decision: "approve",
                    ...(why.trim() ? { reason: why.trim() } : {}),
                  })
                }
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="destructive"
                disabled={decide.isPending || why.trim().length < 5}
                onClick={() =>
                  decide.mutate({
                    approvalRequestId: r.approvalRequestId,
                    decision: "reject",
                    reason: why.trim(),
                  })
                }
              >
                Reject
              </Button>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
