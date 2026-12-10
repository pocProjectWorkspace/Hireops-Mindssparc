"use client";

import { useEffect, useRef } from "react";
import type { ListCandidatesOutput } from "@hireops/api-types";
import { Avatar, Badge, ScoreMeter, cn } from "@/components/ui";
import type { BadgeTone } from "@/components/ui";
import { useApplicationStageLabel } from "@/components/TenantLabelsProvider";
import { useScreeningScoreVisible } from "@/components/ScreeningScoreProvider";
import { ScreeningChips } from "./ScreeningChips";

// Zod's z.unknown() typing makes the property optional in the inferred
// type, which the strict Row would otherwise reject. Loosen the prop
// shape to match what useQuery actually hands us per row.
type RawRow = ListCandidatesOutput["rows"][number];
type Row = Omit<RawRow, "aiScoreExplanation"> & { aiScoreExplanation?: unknown };

/**
 * Time-in-stage: label + a Badge tone that escalates with SLA pressure.
 * Breach rows are always error-toned; feed rows warm up as they age.
 */
function fmtHours(h: number): string {
  return h < 1 ? "<1h" : h < 48 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

function timeInStage(
  stageEnteredAt: string,
  variant: "breach" | "feed",
  slaHours?: number | null,
): {
  label: string;
  tone: BadgeTone;
} {
  const hours = Math.floor((Date.now() - new Date(stageEnteredAt).getTime()) / (60 * 60 * 1000));
  // D-25 — a breach says how far PAST the stage's SLA, not just time in stage.
  if (variant === "breach" && slaHours != null && hours > slaHours) {
    return {
      label: `${fmtHours(hours - slaHours)} over the ${fmtHours(slaHours)} SLA`,
      tone: "error",
    };
  }
  const label = `${fmtHours(hours)} in stage`;
  if (variant === "breach") return { label, tone: "error" };
  const tone: BadgeTone = hours >= 72 ? "error" : hours >= 24 ? "warning" : "neutral";
  return { label, tone };
}

/**
 * A candidate row shared by the Hot Zone (SLA-breach) and Momentum feed.
 * Initials avatar · name (prominent) · email + stage Badge (secondary) on
 * the left; AI score meter + escalating time-in-stage Badge on the right.
 * The whole row is one button — click anywhere opens the drawer. Breach
 * rows carry a red left rule.
 */
export function TriageCard({
  row,
  variant,
  selected = false,
  onOpen,
}: {
  row: Row;
  variant: "breach" | "feed";
  selected?: boolean;
  onOpen: (ids: { candidateId: string; applicationId: string }) => void;
}) {
  const applicationStageLabel = useApplicationStageLabel();
  const name = row.fullName ?? "(no name on file)";
  const scoreVisible = useScreeningScoreVisible();
  const { label: inStageLabel, tone: inStageTone } = timeInStage(
    row.stageEnteredAt,
    variant,
    row.slaHours,
  );

  // UX-01: pull the selected row into view within the single triage
  // scroller — chiefly for a `?candidateId=` deep link that lands with a
  // row selected below the fold. `block: "nearest"` is a no-op when the
  // row is already visible, so clicking a visible row never jerks the feed.
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: "nearest" });
  }, [selected]);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onOpen({ candidateId: row.candidateId, applicationId: row.applicationId })}
      aria-pressed={selected}
      className={cn(
        // px-6 + a full-size avatar + the score/SLA cluster left the name and
        // email a sliver on a phone; tighten the gutter and the right gap there.
        "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors sm:px-6",
        "focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand-500",
        variant === "breach" && "border-l-2 border-l-status-error-500",
        selected ? "bg-brand-50" : "hover:bg-neutral-50",
      )}
    >
      <Avatar name={name} seed={row.candidateId} size="md" />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-neutral-900">{name}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-2">
          {row.roleTitle ? (
            <span className="shrink-0 truncate text-xs font-medium text-neutral-700">
              {row.roleTitle}
            </span>
          ) : null}
          <span className="truncate text-xs text-neutral-500">{row.email ?? "—"}</span>
          <Badge tone="neutral" className="shrink-0">
            {applicationStageLabel(row.stage)}
          </Badge>
        </div>
        {/* PC-7 — notice / location / CTC (pay only if the role may see it) +
            knockout verdict (fail vs unknown). */}
        <div className="mt-1">
          <ScreeningChips screening={row.screening} knockout={row.knockout} />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-4">
        {scoreVisible ? <ScoreMeter score={row.aiScore ?? null} /> : null}
        <Badge tone={inStageTone} pill className="tabular-nums">
          {inStageLabel}
        </Badge>
      </div>
    </button>
  );
}
