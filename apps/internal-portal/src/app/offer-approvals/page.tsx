import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { AppShell } from "@/components/nav/AppShell";
import { RoleNotice } from "@/components/nav/RoleNotice";
import { PageHeader } from "@/components/patterns";
import { PageContainer } from "@/components/nav/PageContainer";
import { OfferApprovalsQueue } from "@/components/offers/OfferApprovalsQueue";

export const dynamic = "force-dynamic"; // Auth-gated + reads live approval state.

/**
 * D-35 — the HR head's queue for offers above the comp band. The API already
 * routed these to the HR head (requestOfferApproval / decideOfferApproval);
 * there was no screen to act on them, so an above-band offer sat at
 * "Awaiting HR head" forever.
 */
export default async function OfferApprovalsPage() {
  const session = await requireAuth();
  const isAdmin = session.roles.includes("admin");
  const allowed = sessionCan(session, "offers.approve");

  return (
    <AppShell
      title="Offer approvals"
      isAdmin={isAdmin}
      roles={session.roles}
      active="offer-approvals"
      user={sessionUserChip(session)}
    >
      {allowed ? (
        <PageContainer className="space-y-6">
          <PageHeader
            title="Offer approvals"
            subtitle="Offers above the role's comp band wait here for the HR head. Approve to let the recruiter extend it, or reject with a reason."
          />
          <OfferApprovalsQueue />
        </PageContainer>
      ) : (
        <RoleNotice
          title="Offer approvals isn't available for your role"
          hint="This queue is for the HR head. If you need access, ask an administrator."
        />
      )}
    </AppShell>
  );
}
