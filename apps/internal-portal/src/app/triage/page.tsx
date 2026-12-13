import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { RoleNotice } from "@/components/nav/RoleNotice";
import { AppShell } from "@/components/nav/AppShell";
import { createServerTRPCCaller } from "@/lib/trpc-server";
import { UndoToastProvider } from "@/components/triage/UndoToastProvider";
import { CandidateDetailDrawer } from "@/components/triage/CandidateDetailDrawer";
import { TriageQueue } from "@/components/triage/TriageQueue";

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
export default async function TriagePage({
  searchParams,
}: {
  searchParams: Promise<{ candidateId?: string; applicationId?: string }>;
}) {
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
  // Triage — the recruiter's work queue (Awaiting decision / Past SLA / New
  // applications), with one-click actions. Counts land server-rendered.
  void (await searchParams);
  const caller = createServerTRPCCaller(session);
  const [decision, sla, fresh, reqs] = await Promise.all([
    caller.listCandidatesByRequisition({ awaitingDecision: true, page: { offset: 0, limit: 1 } }),
    caller.listCandidatesByRequisition({ pastSlaOnly: true, page: { offset: 0, limit: 1 } }),
    caller.listCandidatesByRequisition({
      stage: "application_received",
      page: { offset: 0, limit: 1 },
    }),
    caller.listMyRequisitionsV2({ limit: 200 }).catch(() => ({ rows: [] })),
  ]);
  const requisitionOptions = reqs.rows
    .filter((r) => r.status !== "cancelled")
    .map((r) => ({
      id: r.id,
      label: `${r.displayRef ? `${r.displayRef} · ` : ""}${r.title ?? "Untitled role"}`,
    }))
    .sort((a, b) => a.label.localeCompare(b.label));

  return (
    <UndoToastProvider>
      <AppShell
        title="Triage"
        isAdmin={session.roles.includes("admin")}
        roles={session.roles}
        active="triage"
        user={sessionUserChip(session)}
      >
        <TriageQueue
          initialCounts={{
            decision: decision.page.total,
            sla: sla.page.total,
            new: fresh.page.total,
          }}
          requisitionOptions={requisitionOptions}
        />
        <CandidateDetailDrawer />
      </AppShell>
    </UndoToastProvider>
  );
}
