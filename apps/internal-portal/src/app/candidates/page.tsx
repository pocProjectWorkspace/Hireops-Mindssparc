import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { createServerTRPCCaller } from "@/lib/trpc-server";
import { AppShell } from "@/components/nav/AppShell";
import { RoleNotice } from "@/components/nav/RoleNotice";
import { UndoToastProvider } from "@/components/triage/UndoToastProvider";
import { CandidateDetailDrawer } from "@/components/triage/CandidateDetailDrawer";
import { CandidatesByRoleList } from "@/components/recruiter/CandidatesByRoleList";
import { sourceLabelOverrides, type TenantSourceRow } from "@hireops/api-types";

export const dynamic = "force-dynamic"; // Auth-gated + reads live pipeline state.

/**
 * RECR-02 — the recruiter's "All candidates" surface, grouped by requisition.
 * A genuine new surface (there was no grouped candidates table before). Server-
 * renders the grouped rows via listCandidatesByRequisition; the client owns
 * search / stage / source filters and the row actions. Persona-gated to
 * recruiter / admin (enforced by the API too); another role gets a calm notice.
 *
 * The existing triage CandidateDetailDrawer is reused via ?candidateId /
 * ?applicationId; UndoToastProvider wraps the tree because the row actions fire
 * advance / reject mutations with undo.
 */

export default async function CandidatesPage({
  searchParams,
}: {
  searchParams: Promise<{ requisitionId?: string; view?: string }>;
}) {
  const { requisitionId: reqParam, view } = await searchParams;
  // Triage shortcut views: ?view=sla (past their stage SLA), ?view=new (new applications).
  const initialPastSla = view === "sla";
  const initialStage = view === "new" ? ("application_received" as const) : undefined;
  const initialRequisitionId = reqParam && /^[0-9a-f-]{36}$/i.test(reqParam) ? reqParam : undefined;
  const session = await requireAuth();
  const isAdmin = session.roles.includes("admin");
  const allowed = sessionCan(session, "candidates.triage");

  if (!allowed) {
    return (
      <AppShell
        title="Candidates"
        isAdmin={isAdmin}
        roles={session.roles}
        active="candidates"
        user={sessionUserChip(session)}
      >
        <RoleNotice
          title="Candidates isn't available for your role"
          hint="This surface is for recruiters. If you need access, ask an administrator to add the recruiter role to your membership."
        />
      </AppShell>
    );
  }

  const caller = createServerTRPCCaller(session);
  const initial = await caller.listCandidatesByRequisition({
    ...(initialRequisitionId ? { requisitionId: initialRequisitionId } : {}),
    ...(initialPastSla ? { pastSlaOnly: true } : {}),
    ...(initialStage ? { stage: initialStage } : {}),
  });
  const sourcesRes = await caller
    .listTenantSources({})
    .catch(() => ({ rows: [] as TenantSourceRow[] }));

  // The registry (G04) drives the recruiter surface's source labels + filter.
  // BUG-7: every relabel applies (a disabled channel's past candidates keep the
  // tenant's name for it); only ENABLED channels are offered as a filter.
  const enabledSourceRows = sourcesRes.rows.filter((r) => r.enabled);
  const sourceLabels = sourceLabelOverrides(sourcesRes.rows);
  const enabledSources = enabledSourceRows.map((r) => r.sourceEnum);

  return (
    <UndoToastProvider>
      <AppShell
        title="Candidates"
        isAdmin={isAdmin}
        roles={session.roles}
        active="candidates"
        user={sessionUserChip(session)}
      >
        <CandidatesByRoleList
          initial={initial}
          sourceLabels={sourceLabels}
          enabledSources={enabledSources}
          initialRequisitionId={initialRequisitionId}
          initialPastSla={initialPastSla}
          initialStage={initialStage}
        />
        <CandidateDetailDrawer />
      </AppShell>
    </UndoToastProvider>
  );
}
