import { requireAuth, sessionCan, sessionUserChip } from "@/lib/auth";
import { createServerTRPCCaller } from "@/lib/trpc-server";
import { AppShell } from "@/components/nav/AppShell";
import { PersonaDashboard } from "@/components/dashboard/PersonaDashboard";
import { HrHeadDashboard } from "@/components/dashboard/HrHeadDashboard";
import { RecruiterDashboard } from "@/components/dashboard/RecruiterDashboard";
import { AdminDashboard } from "@/components/dashboard/AdminDashboard";
import { PanelDashboard } from "@/components/panel/PanelDashboard";
import { RequirementOwnerDashboard } from "@/components/requirements/RequirementOwnerDashboard";
import { DiverseSlateShortRoles } from "@/components/diversity/DiverseSlateShortRoles";

export const dynamic = "force-dynamic"; // Auth-gated, per-session data.

/**
 * DASH-01 / HRHEAD-01 — the persona landing dashboard (`/dashboard`).
 *
 * The authenticated home surface: `/` redirects here. getMyDashboard (in-process
 * caller) returns the KPI + recommended-action payload for the caller's persona.
 * HRHEAD-01: an hr_head caller additionally gets the bespoke HR-head surface
 * (getHrHeadDashboardExtras — hero KPI + funnel + inline approvals + risk rail),
 * with the getMyDashboard hr_head actions feeding its "Tasks due today" strip.
 * Every other persona (incl. admin) keeps the DASH-01 PersonaDashboard.
 * Server-rendered — the page lands with real data, no client loading flash.
 */
export default async function DashboardPage() {
  const session = await requireAuth();
  const caller = createServerTRPCCaller(session);
  const data = await caller.getMyDashboard();

  // admin gets the bespoke admin console home (AD-01) — governance tiles + tasks
  // + quick actions. Takes precedence over every other persona branch.
  // D-64 — each bespoke home is chosen by the CAPABILITY its data needs, not the
  // base role alone: a custom role based on HR head without the approvals queue
  // crashed Home. Without it, the generic dashboard is shown.
  const isAdmin = session.roles.includes("admin") && sessionCan(session, "admin.console");
  const setup = sessionCan(session, "settings.tenant_config")
    ? await caller.getTenantSetup({})
    : null;
  const setupPending = Boolean(
    setup && setup.starterPack !== null && setup.onboardingStatus !== "completed",
  );
  // hr_head (but not the admin superset) gets the bespoke surface.
  const isHrHead =
    session.roles.includes("hr_head") &&
    !session.roles.includes("admin") &&
    sessionCan(session, "requisitions.approvals_read");
  // panel_member (but not the admin superset, and not also an hr_head) gets the
  // bespoke panel workboard as home (PANEL-01).
  const isPanel =
    session.roles.includes("panel_member") &&
    !session.roles.includes("admin") &&
    !session.roles.includes("hr_head") &&
    sessionCan(session, "interviews.panel");
  // hiring_manager (the requirement owner; not admin/hr_head) gets the bespoke
  // requirement-owner dashboard (RO-01).
  const isRequirementOwner =
    session.roles.includes("hiring_manager") &&
    !session.roles.includes("admin") &&
    !session.roles.includes("hr_head") &&
    !session.roles.includes("panel_member") &&
    sessionCan(session, "requisitions.owner_dashboard");
  // recruiter (not admin/hr_head; and not primarily a requirement owner) gets
  // the bespoke recruiter dashboard (RECR-01).
  const isRecruiter =
    session.roles.includes("recruiter") &&
    !session.roles.includes("admin") &&
    !session.roles.includes("hr_head") &&
    !isRequirementOwner &&
    sessionCan(session, "candidates.recruiter_dashboard");

  return (
    <AppShell
      title="Home"
      isAdmin={session.roles.includes("admin")}
      roles={session.roles}
      active="home"
      user={sessionUserChip(session)}
    >
      {/* PC-26 — TA / HR tile: open roles short of their diverse slate (counts
          only). Renders nothing when the tenant has the feature off. */}
      {(isAdmin || isHrHead || isRecruiter) &&
      sessionCan(session, "governance.diversity_slate_view") ? (
        <DiverseSlateShortRoles variant="tile" />
      ) : null}
      {/* C1-F11 — until go-live, admins of a console-provisioned tenant (it carries
          a starter-pack marker) are pointed at the setup wizard. Tenants made by
          seed scripts before F11 never see the banner. */}
      {isAdmin && setupPending ? (
        <div className="mx-4 mt-4 rounded-md border border-status-info-200 bg-status-info-50 px-4 py-3 text-sm text-status-info-800 lg:mx-8">
          Your organisation&apos;s setup is not finished.{" "}
          <a href="/setup" className="font-medium underline">
            Continue tenant setup
          </a>
        </div>
      ) : null}
      {isAdmin ? (
        <AdminDashboard
          initialExtras={await caller.getAdminDashboardExtras()}
          tasks={data.actions}
          displayName={session.email?.split("@")[0] ?? "there"}
        />
      ) : isHrHead ? (
        <HrHeadDashboard
          initialExtras={await caller.getHrHeadDashboardExtras()}
          tasks={data.actions}
          displayName={session.email?.split("@")[0] ?? "there"}
        />
      ) : isPanel ? (
        <PanelDashboard
          initialBoard={await caller.getPanelDashboard()}
          initialInterviews={(await caller.listMyPanelInterviews({})).rows}
          displayName={session.email?.split("@")[0] ?? "there"}
        />
      ) : isRequirementOwner ? (
        <RequirementOwnerDashboard
          initial={await caller.getRequirementOwnerDashboard()}
          displayName={session.email?.split("@")[0] ?? "there"}
        />
      ) : isRecruiter ? (
        <RecruiterDashboard
          initialExtras={await caller.getRecruiterDashboardExtras()}
          initialInterviews={
            sessionCan(session, "interviews.manage")
              ? (await caller.listUpcomingInterviews({ status: "scheduled", limit: 5 })).rows
              : []
          }
          kpis={data.kpis}
          displayName={session.email?.split("@")[0] ?? "there"}
        />
      ) : (
        <PersonaDashboard data={data} />
      )}
    </AppShell>
  );
}
