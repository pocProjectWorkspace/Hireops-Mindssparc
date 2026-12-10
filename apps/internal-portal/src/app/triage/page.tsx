import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { RoleNotice } from "@/components/nav/RoleNotice";
import { createServerTRPCCaller } from "@/lib/trpc-server";
import { AppShell } from "@/components/nav/AppShell";
import { UndoToastProvider } from "@/components/triage/UndoToastProvider";
import { FilterChipsBar } from "@/components/triage/FilterChipsBar";
import { HotZone } from "@/components/triage/HotZone";
import { MomentumFeed } from "@/components/triage/MomentumFeed";
import { HOT_ZONE_PAGE, MOMENTUM_PAGE } from "@/lib/triage-paging";
import { CandidateDetailDrawer } from "@/components/triage/CandidateDetailDrawer";
import { loadScreeningScoreVisible } from "@/lib/tenant-ui-settings";

export const dynamic = "force-dynamic"; // Auth-gated + reads searchParams.

/**
 * Module 1b — the real recruiter triage screen.
 *
 * Server-renders two parallel listCandidates calls (Hot Zone for SLA
 * breaches; Momentum Feed for fresh applications sorted by AI score)
 * via Promise.all so the page lands with data — no client-side
 * loading flash on first paint.
 *
 * Client components downstream re-fetch via React Query when filter
 * chips change (URL-driven state). The drawer mounts/unmounts off
 * ?candidateId; everything else (toast, filters) is sibling to it.
 *
 * The UndoToastProvider must wrap both the list (which fires
 * mutations) and the toast itself; placing it at the top of /triage
 * keeps that contract local — Module 1a's RootErrorBoundary +
 * TRPCProvider stay in the global layout.
 */
export default async function TriagePage() {
  const session = await requireAuth();
  // Recruiter surface (D-26): a role without candidates.triage (e.g. a hiring
  // manager opening /triage by URL) gets the same calm notice as the
  // Candidates page instead of every candidate on every requisition.
  if (!sessionCan(session, "candidates.triage")) {
    return (
      <AppShell
        title="Triage"
        isAdmin={session.roles.includes("admin")}
        roles={session.roles}
        active="triage"
        user={sessionUserChip(session)}
      >
        <RoleNotice
          title="Triage isn't available for your role"
          hint="Triage is for recruiters. Your requisitions and interviews are in the menu on the left."
        />
      </AppShell>
    );
  }
  const caller = createServerTRPCCaller(session);
  // With the AI score hidden for this tenant, don't rank by it either.
  const momentumSort = (await loadScreeningScoreVisible()) ? "ai_score_desc" : "recent";

  // D-25 — the requisition filter had no options passed in, so it was
  // permanently greyed out at "All requisitions".
  const reqOptions = await caller
    .listMyRequisitionsV2({ limit: 100 })
    .then((r) =>
      r.rows
        .filter((x) => x.status !== "cancelled")
        .map((x) => ({ id: x.id, label: x.title ?? "Untitled role" }))
        .sort((a, b) => a.label.localeCompare(b.label)),
    )
    .catch(() => [] as { id: string; label: string }[]);
  const [breaches, momentum] = await Promise.all([
    // PC-5 — offset mode (first page + total); the lists page client-side.
    caller.listCandidates({
      filters: { slaBreachOnly: true },
      pagination: { limit: HOT_ZONE_PAGE, offset: 0 },
      sort: "sla_breach",
    }),
    caller.listCandidates({
      filters: { stage: "application_received" },
      pagination: { limit: MOMENTUM_PAGE, offset: 0 },
      sort: momentumSort,
    }),
  ]);

  return (
    <UndoToastProvider>
      <AppShell
        title="Triage"
        isAdmin={session.roles.includes("admin")}
        roles={session.roles}
        active="triage"
        user={sessionUserChip(session)}
        fill
      >
        <FilterChipsBar requisitionOptions={reqOptions} />
        {/* UX-01: one scroll container for the whole feed. Both section
            headers pin as `sticky top-0` inside THIS scroller, the classic
            stacked-sticky-group handoff (Hot Zone pins, then Momentum pushes
            it away and pins). No per-section overflow. The filter bar above
            and the drawer (fixed) sit outside the scroller. */}
        <div className="min-h-0 flex-1 overflow-y-auto">
          <HotZone initial={breaches} />
          <MomentumFeed initial={momentum} />
        </div>
        <CandidateDetailDrawer />
      </AppShell>
    </UndoToastProvider>
  );
}
