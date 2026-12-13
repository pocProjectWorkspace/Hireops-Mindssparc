import { redirect } from "next/navigation";
import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { RoleNotice } from "@/components/nav/RoleNotice";
import { AppShell } from "@/components/nav/AppShell";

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
  // Triage is now a shortcut into the single Candidates view (requisition ID,
  // candidate ID, AI score, role, stage — all filterable), opened on the
  // candidates past their stage SLA. A drawer deep link is carried over.
  const sp = await searchParams;
  const q = new URLSearchParams({ view: "sla" });
  if (sp.candidateId) q.set("candidateId", sp.candidateId);
  if (sp.applicationId) q.set("applicationId", sp.applicationId);
  redirect(`/candidates?${q.toString()}`);
}
