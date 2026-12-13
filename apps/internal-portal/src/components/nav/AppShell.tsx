/**
 * AppShell — the internal-portal application shell (DESIGN-01).
 *
 * Replaces the old top PortalHeader with a fixed left sidebar + a content
 * column (page-header row + scrollable body). Server-component-friendly, like
 * PortalHeader was: plain props (title / isAdmin / active / user / actions),
 * static anchors, no client hooks — so it renders inside any server component
 * that already knows the session.
 *
 * Layout contract:
 *   - Root is a full-height flex row; the sidebar is a fixed-width column and
 *     the content column owns its own vertical scroll (sidebar never scrolls
 *     away). This is why admin pages that used `min-h-screen` now simply let
 *     the shell manage height.
 *   - Default body wraps `children` in a scroll region; pages bring their own
 *     max-width container (unchanged from today). `fill` opts a page out of
 *     that scroll wrapper so two-pane / full-height surfaces (triage feed,
 *     approvals queue) can manage their own height — they render as a flex
 *     column child that fills the viewport.
 *
 * Candidate/auth surfaces (/t/…, /offer/[token], /privacy, /login) get NO
 * shell.
 */
import type { ReactNode } from "react";
import type { Capability, CapabilityBundle, PlatformModuleKey } from "@hireops/api-types";
import { capsAllow } from "@/lib/nav-capabilities";
import { RoleName } from "@/lib/role-labels";
import {
  IconHome,
  IconTriage,
  IconApprovals,
  IconOnboarding,
  IconOffboarding,
  IconRequisitions,
  IconSkillWeighting,
  IconReqApprovals,
  IconInterviews,
  IconPanel,
  IconPanelBoard,
  IconMarketIntel,
  IconFeasibility,
  IconHrCases,
  IconHrRounds,
  IconCompOffers,
  IconHrAnalytics,
  IconDocuments,
  IconCaseAudit,
  IconPolicies,
  IconWorkflows,
  IconBranding,
  IconAudit,
  IconCosts,
  IconAiSettings,
  IconReports,
  IconMetrics,
  IconAskData,
  IconGovernance,
  IconExecAudit,
  IconIntegrations,
  IconSources,
  IconBusinessUnits,
  IconCompBands,
  IconPanelPools,
  IconSlaThresholds,
  IconGovernancePolicy,
  IconRetentionPolicy,
  IconUsers,
  IconMissingInfo,
  IconMessaging,
  IconSystemSetup,
  IconBiasShield,
  IconLearning,
  IconSignOut,
} from "./nav-icons";
import { MobileNav } from "./MobileNav";
import { NavGroup } from "./NavGroup";
import { BrandWordmark } from "./BrandWordmark";
import { PlatformFooter } from "./PlatformFooter";
import { IrisProvider } from "@/components/iris/IrisProvider";
import { IrisLauncher } from "@/components/iris/IrisLauncher";
import { OnboardingJourney } from "@/components/onboarding-journey/OnboardingJourney";

export type PortalNavKey =
  | "home"
  | "triage"
  | "candidates"
  | "shortlist"
  | "approvals"
  | "onboarding"
  | "offboarding"
  | "requisitions"
  | "skill-weighting"
  | "requisition-approvals"
  | "offer-approvals"
  | "approval-tracker"
  | "jd-library"
  | "panel-setup"
  | "insights"
  | "metrics"
  // R0.2 — the /reports catalog (distinct from "reports", the admin-only
  // /admin/reports surface that re-homes into it later).
  | "reports-catalog"
  // ASK-DATA — natural-language analytics (/ask-data)
  | "ask-data"
  | "governance"
  | "exec-audit"
  | "interviews"
  | "missing-info"
  | "panel"
  | "panel-board"
  | "panel-feedback"
  | "panel-history"
  // PC-8 — a member's own interview availability (weekly windows + OOO)
  | "availability"
  // PC-8 — tenant scheduling settings (durations, working hours, buffers, …)
  | "scheduling-settings"
  | "hr-documents"
  | "case-audit"
  | "hr-policies"
  | "market-intelligence"
  | "feasibility"
  | "hr-cases"
  | "hr-rounds"
  | "comp-offers"
  | "hr-analytics"
  // P0.1B — internal partner administration (admin + hr_ops, main nav)
  | "partners"
  | "workflows"
  | "branding"
  | "audit"
  | "costs"
  | "ai-settings"
  | "reports"
  | "integrations"
  | "sources"
  | "users"
  | "roles"
  // AD-03 admin persona pass
  | "messaging"
  | "system-setup"
  | "bias-shield"
  // T1.3 — configurable approval routing (G13)
  | "approval-routing"
  // T1.4 — email/notification copy overrides (G09)
  | "email-templates"
  // T2.1 — required-candidate-field policy (G05)
  | "candidate-fields"
  | "interview-templates"
  // C2-F12 — applicability: which template applies to which requisition
  | "applicability"
  // T3.1 — business-unit management (G14)
  | "business-units"
  // T3.2 — comp-band library (G15)
  | "comp-bands"
  // T3.3 — panel-pool library (G16)
  | "panel-pools"
  // C1-F3 — organisation (entities, locations), job architecture, tenant lists
  | "organisation"
  | "job-architecture"
  | "lists"
  // T4.1 — tenant-configurable SLA thresholds
  | "sla-thresholds"
  // C2-F7 — policy parameters (screening, uploads, offers, AI interview, notetaker, reports)
  | "policy-parameters"
  // CFG-LITE — tenant display labels (stage + interview-recommendation wording)
  | "labels"
  // T4.2 — configurable governance/compliance policy
  | "governance-policy"
  // PC-26 — diverse-slate requirement (tenant diversitySlate block)
  | "diversity-slate"
  // T4.3 — document retention policy + overdue register
  | "retention-policy"
  // R1.5b — scheduled report-digest configuration (cadence, recipients, hour)
  | "report-digests"
  // LD-1B — the L&D catalogue + tracks pushed onto a hire's onboarding case
  | "learning"
  // PC-16 — accepted-not-joined watchlist (facts only) + engagement timeline
  | "joining-watchlist"
  // PC-14 — pre-joining engagement settings + company updates (admin)
  | "pre-joining"
  // PC-18 — per-business-unit welcome guide source + generated versions (admin)
  | "welcome-content"
  // C1-F11 — the tenant setup wizard + configuration export / import
  | "tenant-setup"
  | "config-transfer";

// ONBOARD-1: NavItem is exported so the onboarding journey can render the
// same nav items the sidebar shows (filtered by role via navItemsForRoles).
export interface NavItem {
  key: PortalNavKey;
  label: string;
  href: string;
  icon: ReactNode;
  /**
   * C2-F1 capability gate. Omitted → visible to everyone. When set, the item
   * shows only if the member holds ANY of these capabilities (no admin bypass —
   * admin holds them through its platform default bundle). Admin-section items
   * additionally need `admin.console` (`console`).
   */
  caps?: Capability[];
  /** C2-F1 — an Admin-section item: also requires `admin.console`. */
  console?: boolean;
  /**
   * C1-F10 (D4) — the platform module this surface belongs to. When the
   * tenant has the module switched off the item is hidden (NavGroup /
   * MobileNav read the entitlements from TenantModulesProvider). Omitted →
   * core surface, always shown subject to `caps`.
   */
  module?: PlatformModuleKey;
}

export const MAIN_NAV: NavItem[] = [
  // DASH-01: the persona landing dashboard is Home — first item, all roles.
  { key: "home", label: "Home", href: "/dashboard", icon: <IconHome /> },
  {
    // RBAC-01: Triage is the recruiter's candidate-scoring feed — recruiter +
    // admin (was a legacy un-gated leftover). Matches the listCandidates read.
    key: "triage",
    label: "Triage",
    href: "/triage",
    icon: <IconTriage />,
    caps: ["candidates.triage"],
  },
  {
    // RECR-02: the recruiter's grouped-by-role candidates surface + the AI
    // shortlist. recruiter + admin, matching the RECRUITER_SURFACE_ROLES API
    // gate on listCandidatesByRequisition / listShortlist.
    key: "candidates",
    label: "Candidates",
    href: "/candidates",
    icon: <IconUsers />,
    caps: ["candidates.triage"],
  },
  {
    key: "shortlist",
    label: "AI Shortlist",
    href: "/shortlist",
    icon: <IconFeasibility />,
    caps: ["candidates.triage"],
  },
  {
    // RBAC-01: the agent-draft approval queue — owned by the recruiter
    // (owning_recruiter approves) + admin (was legacy un-gated).
    key: "approvals",
    label: "Approvals",
    href: "/approvals",
    icon: <IconApprovals />,
    caps: ["candidates.triage"],
  },
  {
    // RBAC-01: onboarding is worked by the recruiter (day-0) and HR ops —
    // recruiter + hr_ops + people_ops + admin (was legacy un-gated).
    key: "onboarding",
    label: "Onboarding",
    href: "/onboarding",
    module: "onboarding",
    icon: <IconOnboarding />,
    caps: ["onboarding.manage"],
  },
  {
    // PC-16 — accepted-not-joined candidates during their notice period: last
    // contact, last check-in answer, open signals (each the candidate's own
    // words). recruiter + hr_head (TA lead) + admin, matching the
    // JOINING_WATCHLIST_ROLES API gate.
    key: "joining-watchlist",
    label: "Joining watchlist",
    href: "/joining-watchlist",
    module: "pre_joining_engagement",
    icon: <IconOnboarding />,
    caps: ["onboarding.prejoining_watchlist"],
  },
  {
    // OFFBOARD-03: departures are an HR operation — hr_ops + people_ops + admin
    // only (NOT recruiter). Matches the OFFBOARD_MANAGE_ROLES API gate.
    key: "offboarding",
    label: "Offboarding",
    href: "/offboarding",
    icon: <IconOffboarding />,
    caps: ["onboarding.offboarding"],
  },
  {
    // HROPS-01: the HR-Ops offer-desk workspace — cases post-technical-rounds.
    // hr_ops + admin, matching the HR_OPS_CASE_ROLES API gate.
    key: "hr-cases",
    label: "HR cases",
    href: "/hr-cases",
    icon: <IconHrCases />,
    caps: ["hr_ops.cases"],
  },
  {
    // HROPS-01: the HR-round scheduler + assessment view. hr_ops + admin.
    key: "hr-rounds",
    label: "HR rounds",
    href: "/hr-rounds",
    icon: <IconHrRounds />,
    caps: ["hr_ops.cases"],
  },
  {
    key: "requisitions",
    label: "Requisitions",
    href: "/requisitions",
    icon: <IconRequisitions />,
    caps: ["requisitions.workspace"],
  },
  {
    // RO-01: the requirement-owner's approval tracker — where their submitted
    // requisitions stand in the approval spine. hiring_manager + admin (the
    // hr_head equivalent is /requisition-approvals, the decision queue).
    key: "approval-tracker",
    label: "Approval tracker",
    href: "/approval-tracker",
    icon: <IconReqApprovals />,
    caps: ["requisitions.owner_dashboard"],
  },
  {
    // RO-02: standalone skill-weighting surface — hiring_manager (the
    // requirement owner) + admin, matching the listRequisitionsForSkillWeighting
    // API gate.
    key: "skill-weighting",
    label: "Skill weighting",
    href: "/skill-weighting",
    icon: <IconSkillWeighting />,
    caps: ["requisitions.write"],
  },
  {
    key: "requisition-approvals",
    label: "Requisition approvals",
    href: "/requisition-approvals",
    icon: <IconReqApprovals />,
    caps: ["requisitions.approvals_read"],
  },
  {
    // D-35 — the HR head's queue for above-band offers.
    key: "offer-approvals",
    label: "Offer approvals",
    href: "/offer-approvals",
    icon: <IconReqApprovals />,
    caps: ["offers.approve"],
  },
  // RO-03: the hiring-manager persona surfaces. hiring_manager + admin only,
  // matching the HM_INSIGHTS_ROLES API gate; every read is scoped to the
  // caller's own requisitions.
  {
    key: "jd-library",
    label: "Job descriptions",
    href: "/jd-library",
    icon: <IconDocuments />,
    caps: ["requisitions.owner_insights"],
  },
  {
    key: "panel-setup",
    label: "Panel setup",
    href: "/panel-setup",
    icon: <IconInterviews />,
    caps: ["requisitions.owner_insights"],
  },
  {
    key: "insights",
    label: "Insights",
    href: "/insights",
    icon: <IconHrAnalytics />,
    caps: ["requisitions.owner_insights"],
  },
  {
    // METRICS-01: the HR analytics surface — hr_head (the people-metrics
    // owner) + admin only, matching the getHrMetrics API gate. Lives in the
    // main nav (not Admin) so hr_head, who has no Admin group, can reach it.
    key: "metrics",
    label: "Metrics",
    href: "/metrics",
    icon: <IconMetrics />,
    caps: ["reports.hr_metrics"],
  },
  {
    // R0.2: the reporting catalog — one filter bar over every report.
    // admin + hr_head + hr_ops, matching the REPORTS_READ_ROLES API gate.
    // Sits with the other analytics entries in the main nav (not Admin) so
    // hr_head and hr_ops, who have no Admin group, can reach it.
    key: "reports-catalog",
    label: "Reports",
    href: "/reports",
    icon: <IconReports />,
    caps: ["reports.read"],
  },
  {
    // ASK-DATA: natural-language questions over the same reporting layer —
    // matching the API's ASK_DATA_ROLES. A hiring manager's answers are
    // scoped server-side to the requisitions they manage.
    key: "ask-data",
    label: "Ask your data",
    href: "/ask-data",
    module: "ask_data",
    icon: <IconAskData />,
    caps: ["reports.ask_data"],
  },
  {
    // HRHEAD-03: Policy & Governance — the settings blocks (screening privacy,
    // feedback sharing), the active risk-flag panel + retention reference.
    // hr_head (governance owner) + admin, matching the API gate.
    key: "governance",
    label: "Governance",
    href: "/governance",
    icon: <IconGovernance />,
    caps: ["governance.manage"],
  },
  {
    // HRHEAD-03: Executive Audit — compliance score, KPIs, risk-alert feed +
    // per-stage SLA table. Separate from Governance (audit vs config).
    key: "exec-audit",
    label: "Exec audit",
    href: "/exec-audit",
    icon: <IconExecAudit />,
    caps: ["governance.manage"],
  },
  {
    // HRHEAD-02: the HR-head market-intelligence surface (honest benchmarks).
    // hr_head + admin. hiring_manager can also READ via the API, but the nav
    // item stays HR-head-focused to keep the sidebar lean.
    key: "market-intelligence",
    label: "Market intel",
    href: "/market-intelligence",
    module: "market_intel",
    icon: <IconMarketIntel />,
    caps: ["market_intel.feasibility"],
  },
  {
    // HRHEAD-02: per-req feasibility (real AI). hr_head + admin.
    key: "feasibility",
    label: "Feasibility",
    href: "/feasibility",
    icon: <IconFeasibility />,
    caps: ["market_intel.feasibility"],
  },
  {
    // HROPS-03: pre-offer documents & verification — hr_ops + admin only,
    // matching the HR_OPS_DOC_ROLES API gate.
    key: "hr-documents",
    label: "Documents",
    href: "/hr-documents",
    icon: <IconDocuments />,
    caps: ["hr_ops.documents"],
  },
  {
    // HROPS-03: per-case audit trail — hr_ops + admin only.
    key: "case-audit",
    label: "Case audit",
    href: "/case-audit",
    icon: <IconCaseAudit />,
    caps: ["hr_ops.documents"],
  },
  {
    // HROPS-03: curated templates & policies library — hr_ops + admin only.
    key: "hr-policies",
    label: "Policies",
    href: "/hr-policies",
    icon: <IconPolicies />,
    caps: ["hr_ops.documents"],
  },
  {
    key: "interviews",
    label: "Interviews",
    href: "/interviews",
    icon: <IconInterviews />,
    caps: ["interviews.manage"],
  },
  {
    // RECR-03: the recruiter's Missing Info Tracker — deterministic
    // required/optional + real stage-gate, four-state chase lifecycle over the
    // REAL candidate-notification flow. recruiter + admin, matching the
    // RECRUITER_SURFACE_ROLES API gate.
    key: "missing-info",
    label: "Missing info",
    href: "/missing-info",
    icon: <IconMissingInfo />,
    caps: ["candidates.triage"],
  },
  {
    // INT-03: the interviewer's own surface — distinct from /interviews (the
    // recruiter scheduling surface). panel_member + admin only.
    key: "panel",
    label: "My interviews",
    href: "/panel",
    icon: <IconPanel />,
    caps: ["interviews.panel"],
  },
  {
    // PANEL-02: the session board — my interviews as a filterable board.
    // panel_member + admin only. "My interviews" (/panel) stays the card list.
    key: "panel-board",
    label: "My interview board",
    href: "/panel/board",
    icon: <IconPanelBoard />,
    caps: ["interviews.panel"],
  },
  {
    // PANEL-01: the panellist's feedback queue (pending + submitted scorecards).
    key: "panel-feedback",
    label: "Feedback",
    href: "/panel/feedback",
    icon: <IconApprovals />,
    caps: ["interviews.panel"],
  },
  {
    // PANEL-01: the panellist's past interviews (my scores + recommendations).
    key: "panel-history",
    label: "History",
    href: "/panel/history",
    icon: <IconCaseAudit />,
    caps: ["interviews.panel"],
  },
  {
    // PC-8: the member's own weekly interview availability + out-of-office.
    // Anyone who can sit on a panel; recruiters/HMs/admins can also look up
    // other members there. Reuses IconInterviews (no calendar icon exists).
    key: "availability",
    label: "My availability",
    href: "/availability",
    module: "scheduling",
    icon: <IconInterviews />,
    caps: ["interviews.manage", "interviews.panel"],
  },
  {
    // HROPS-02: the comp & offer desk — the hr_ops comp operator's surface.
    // hr_ops + admin, matching the listCompDesk API gate.
    key: "comp-offers",
    label: "Comp & offers",
    href: "/comp-offers",
    icon: <IconCompOffers />,
    caps: ["offers.comp_desk"],
  },
  {
    // HROPS-02: HR analytics — five real charts over the pipeline / offers.
    // hr_ops + admin, matching the getHrAnalytics API gate.
    key: "hr-analytics",
    label: "HR analytics",
    href: "/hr-analytics",
    icon: <IconHrAnalytics />,
    caps: ["offers.comp_desk"],
  },
  {
    // P0.1B: internal partner administration (empanel orgs, invite partner
    // users, assign requisitions). admin + hr_ops, matching the
    // PARTNER_ADMIN_ROLES gate on the partner-admin procedures. Lives in the
    // main nav, not the Admin group, so hr_ops — who has no Admin group — can
    // reach it.
    key: "partners",
    label: "Partners",
    href: "/partners",
    module: "partner_portal",
    icon: <IconBusinessUnits />,
    caps: ["partners.admin"],
  },
];

/**
 * C2-F1 — is this nav item visible to a member holding `held`? Un-gated items
 * always show; gated items need ANY of their capabilities; Admin-section items
 * also need `admin.console`. Pure — shared by the sidebar, the mobile bar and
 * the onboarding journey (all read `held` from CapabilitiesProvider).
 */
export function navItemVisible(item: NavItem, held: CapabilityBundle | null): boolean {
  if (item.console && !capsAllow(held, ["admin.console"])) return false;
  return capsAllow(held, item.caps);
}

/** The items of a nav group a member may see. */
export function navItemsForCapabilities(
  items: NavItem[],
  held: CapabilityBundle | null,
): NavItem[] {
  return items.filter((i) => navItemVisible(i, held));
}

export const ADMIN_NAV: NavItem[] = [
  {
    key: "workflows",
    label: "Workflows",
    href: "/admin/workflows",
    caps: ["admin.agents"],
    icon: <IconWorkflows />,
  },
  {
    key: "branding",
    label: "Theme & branding",
    href: "/admin/branding",
    caps: ["settings.branding"],
    icon: <IconBranding />,
  },
  {
    key: "audit",
    label: "Audit",
    href: "/admin/audit",
    caps: ["governance.audit_log"],
    icon: <IconAudit />,
  },
  {
    key: "costs",
    label: "Costs",
    href: "/admin/costs",
    caps: ["admin.ai_budget"],
    icon: <IconCosts />,
  },
  {
    key: "ai-settings",
    label: "AI settings",
    href: "/admin/ai-settings",
    caps: ["settings.ai"],
    icon: <IconAiSettings />,
  },
  {
    key: "users",
    label: "Users & roles",
    href: "/admin/users",
    caps: ["admin.users"],
    icon: <IconUsers />,
  },
  // C2-F1 — tenant-defined roles: capability bundles with target scopes.
  {
    key: "roles",
    label: "Roles & permissions",
    href: "/admin/roles",
    caps: ["admin.roles"],
    icon: <IconUsers />,
  },
  {
    key: "reports",
    label: "Reports",
    href: "/admin/reports",
    caps: ["reports.admin"],
    icon: <IconReports />,
  },
  {
    key: "integrations",
    label: "Integrations",
    href: "/admin/integrations",
    caps: ["admin.integrations"],
    icon: <IconIntegrations />,
  },
  // T1.1 / G04 — the sourcing-channel registry: declare/enable/label the
  // channels that feed the pipeline (config over the application_source enum).
  {
    key: "sources",
    label: "Sources",
    href: "/admin/sources",
    caps: ["settings.sources_write"],
    icon: <IconSources />,
  },
  // AD-03 — admin persona pass. Honest surfaces: an email delivery log
  // (notification_outbox), system-setup (email alerts + escalation), and the
  // Bias Shield refusal statement (real lexicon posture; no demographic scoring).
  {
    key: "bias-shield",
    label: "Bias Shield",
    href: "/admin/bias-shield",
    caps: ["settings.ai"],
    icon: <IconBiasShield />,
  },
  {
    key: "messaging",
    label: "Messaging",
    href: "/admin/messaging",
    caps: ["governance.audit_log"],
    icon: <IconMessaging />,
  },
  // C1-F11 — the tenant setup wizard (organisation → go-live checklist).
  {
    key: "tenant-setup",
    label: "Tenant setup",
    href: "/setup",
    caps: ["settings.tenant_config"],
    icon: <IconSystemSetup />,
  },
  {
    key: "system-setup",
    label: "System setup",
    href: "/admin/system-setup",
    caps: ["settings.system"],
    icon: <IconSystemSetup />,
  },
  // C1-F11 — configuration export / import (JSON, dry-run diff before apply).
  {
    key: "config-transfer",
    label: "Config export / import",
    href: "/admin/config-transfer",
    caps: ["settings.tenant_config"],
    icon: <IconSystemSetup />,
  },
  // T1.3 — configurable approval routing (G13, option b).
  {
    key: "approval-routing",
    label: "Approval routing",
    href: "/admin/approval-routing",
    caps: ["settings.approval_routing"],
    icon: <IconWorkflows />,
  },
  // T1.4 — email/notification copy overrides (G09). Reuses IconBranding (no
  // dedicated mail icon exists) — this is org copy/branding config.
  {
    key: "email-templates",
    label: "Email templates",
    href: "/admin/email-templates",
    caps: ["settings.email_templates"],
    icon: <IconBranding />,
  },
  // T2.1 — required-candidate-field policy (G05). Reuses IconMissingInfo — this
  // configures the recruiter's Missing Info catalog (requiredness + gates).
  {
    key: "candidate-fields",
    label: "Candidate fields",
    href: "/admin/candidate-fields",
    caps: ["settings.candidate_fields"],
    icon: <IconMissingInfo />,
  },
  // T2.2 — tenant interview round templates + custom scorecard values (G07).
  // Reuses IconInterviews — this configures the interview loop + scorecards.
  {
    key: "interview-templates",
    label: "Interview templates",
    href: "/admin/interview-templates",
    caps: ["settings.interview_templates"],
    icon: <IconInterviews />,
  },
  // C2-F12 — applicability rules (which loop / scorecard applies to which
  // requisition) + the resolved-configuration preview. Reuses IconSources.
  {
    key: "applicability",
    label: "Applicability",
    href: "/admin/applicability",
    caps: ["settings.applicability_read"],
    icon: <IconSources />,
  },
  // T3.1 / G14 — business-unit management (org structure). The managed list
  // drives the requisition wizard's business-unit picker.
  {
    key: "business-units",
    label: "Business units",
    href: "/admin/business-units",
    caps: ["organisation.write"],
    icon: <IconBusinessUnits />,
  },
  // T3.2 / G15 — comp-band library (org structure). The managed bands drive the
  // requisition wizard's comp-band picker + populate the position's comp values.
  {
    key: "comp-bands",
    label: "Comp bands",
    href: "/admin/comp-bands",
    caps: ["offers.comp_bands_write"],
    icon: <IconCompBands />,
  },
  // T3.3 / G16 — panel-pool library (org structure). The managed pools drive an
  // interview-plan round's default panel (upsertInterviewPlan copies the members).
  {
    key: "panel-pools",
    label: "Panel pools",
    href: "/admin/panel-pools",
    caps: ["interviews.panel_pools_write"],
    icon: <IconPanelPools />,
  },
  // C1-F3 — organisation inside the tenant: legal entities, locations
  // (country → region → city) and business unit ↔ entity.
  {
    key: "organisation",
    label: "Organisation",
    href: "/admin/organisation",
    caps: ["organisation.read"],
    icon: <IconBusinessUnits />,
  },
  // C1-F3 — job architecture: functions, levels (grades), job profiles. Drives
  // the requisition wizard's profile / level / function pickers.
  {
    key: "job-architecture",
    label: "Job architecture",
    href: "/admin/job-architecture",
    caps: ["organisation.read"],
    icon: <IconCompBands />,
  },
  // C1-F3 — tenant lists over platform defaults (employment / requisition
  // types, hold, decline, renege and separation reasons, asset types).
  {
    key: "lists",
    label: "Lists",
    href: "/admin/lists",
    caps: ["organisation.read"],
    icon: <IconSources />,
  },
  // CFG-LITE — tenant display labels: stage wording per audience (staff /
  // candidate / partner) + interview-recommendation wording. Wording only —
  // canonical stage + recommendation keys never change. Reuses IconBranding.
  {
    key: "labels",
    label: "Labels",
    href: "/admin/labels",
    caps: ["settings.labels"],
    icon: <IconBranding />,
  },
  // T4.1 — tenant-configurable SLA thresholds. The per-stage hours drive breach
  // detection, urgency, governance and the imminent-alert emails.
  {
    key: "sla-thresholds",
    label: "SLA thresholds",
    href: "/admin/sla-thresholds",
    caps: ["settings.sla"],
    icon: <IconSlaThresholds />,
  },
  // C2-F7 — policy parameters: the remaining policy numbers as tenant settings
  // (screening, uploads, offers, AI interview, notetaker, reports, market gap).
  {
    key: "policy-parameters",
    label: "Policy parameters",
    href: "/admin/policy-parameters",
    caps: ["settings.system"],
    icon: <IconSlaThresholds />,
  },
  // PC-8 — tenant interview-scheduling settings (duration presets, working
  // hours, buffer, notice, horizon, slots offered, link lifetime, reschedules).
  {
    key: "scheduling-settings",
    label: "Interview scheduling",
    href: "/admin/scheduling",
    module: "scheduling",
    caps: ["settings.scheduling"],
    icon: <IconInterviews />,
  },
  // T4.2 — configurable governance/compliance policy. The compliance-score
  // weights + governance SLA knobs that drive the HR-head governance surface.
  {
    key: "governance-policy",
    label: "Governance policy",
    href: "/admin/governance-policy",
    caps: ["governance.manage"],
    icon: <IconGovernancePolicy />,
  },
  // PC-26 — diverse-slate settings: whether voluntary self-ID is collected, the
  // default minimum, the counted stages and which answers count.
  {
    key: "diversity-slate",
    label: "Diverse slate",
    href: "/admin/diversity-slate",
    module: "diversity_slate",
    caps: ["governance.diversity_settings"],
    icon: <IconGovernancePolicy />,
  },
  // T4.3 — document retention policy. The per-type retention years drive the
  // honest "documents past retention" register (erasure stays a manual process).
  {
    key: "retention-policy",
    label: "Retention policy",
    href: "/admin/retention-policy",
    caps: ["governance.manage"],
    icon: <IconRetentionPolicy />,
  },
  // LD-1B — the L&D catalogue (pointers at learning hosted elsewhere) + the
  // curated tracks a recruiter pushes onto one hire's onboarding case.
  {
    key: "learning",
    label: "Learning",
    href: "/admin/learning",
    module: "learning",
    caps: ["onboarding.learning_admin"],
    icon: <IconLearning />,
  },
  // PC-14 — pre-joining engagement: cadence, steps, quiet hours, signals,
  // renege reasons, company updates. (hr_head reaches it from the watchlist.)
  {
    key: "pre-joining",
    label: "Pre-joining engagement",
    href: "/admin/pre-joining",
    module: "pre_joining_engagement",
    caps: ["onboarding.prejoining_settings"],
    icon: <IconOnboarding />,
  },
  // PC-18 — welcome content per business unit: source material, AI draft
  // grounded in it, human review + publish.
  {
    key: "welcome-content",
    label: "Welcome content",
    href: "/admin/welcome-content",
    module: "welcome_guide",
    caps: ["onboarding.prejoining_settings"],
    icon: <IconLearning />,
  },
  // R1.5b — scheduled report digests (cadence, recipients, UTC send hour). The
  // saved block drives the report_digest_scan worker. Reuses IconReports (no
  // dedicated mail/schedule icon exists) — the digest IS the reports pack, on a
  // schedule, so the shared icon is the honest one.
  {
    key: "report-digests",
    label: "Report digests",
    href: "/admin/report-digests",
    caps: ["reports.admin"],
    icon: <IconReports />,
  },
];

/**
 * Sidebar sections — the flat MAIN_NAV / ADMIN_NAV arrays above are the source
 * of truth for each item's definition + persona gate; these section defs only
 * GROUP them (by key) under labeled headings so the sidebar reads as tidy
 * sections instead of one long list. A section is filtered by the same
 * persona visibility as its items and is hidden entirely when the persona sees
 * none of them, so every persona gets only its relevant headers (admin, who
 * sees everything, gets the biggest win). Ordering here is the display order.
 *
 * INVARIANT: every MAIN_NAV / ADMIN_NAV item key must appear in exactly one
 * section below — a key omitted here would never render in the sidebar.
 */
export interface NavSection {
  heading?: string;
  keys: PortalNavKey[];
}

export const MAIN_NAV_SECTIONS: NavSection[] = [
  { keys: ["home"] },
  {
    heading: "Recruiting",
    keys: [
      "triage",
      "candidates",
      "shortlist",
      "approvals",
      "missing-info",
      "interviews",
      "joining-watchlist",
      "partners",
    ],
  },
  {
    heading: "Requisitions",
    keys: [
      "requisitions",
      "approval-tracker",
      "skill-weighting",
      "requisition-approvals",
      "offer-approvals",
      "jd-library",
      "panel-setup",
      "insights",
    ],
  },
  {
    heading: "HR operations",
    keys: [
      "onboarding",
      "offboarding",
      "hr-cases",
      "hr-rounds",
      "comp-offers",
      "hr-analytics",
      "hr-documents",
      "case-audit",
      "hr-policies",
    ],
  },
  {
    heading: "HR leadership",
    keys: [
      "metrics",
      "ask-data",
      "reports-catalog",
      "governance",
      "exec-audit",
      "market-intelligence",
      "feasibility",
    ],
  },
  {
    heading: "Interview panel",
    keys: ["panel", "panel-board", "panel-feedback", "panel-history", "availability"],
  },
];

export const ADMIN_NAV_SECTIONS: NavSection[] = [
  {
    heading: "Admin · Platform",
    keys: [
      "workflows",
      "branding",
      "audit",
      "costs",
      "ai-settings",
      "users",
      "roles",
      "reports",
      "integrations",
      "messaging",
      "bias-shield",
    ],
  },
  {
    heading: "Admin · Configuration",
    keys: [
      "tenant-setup",
      "system-setup",
      "config-transfer",
      "sources",
      "approval-routing",
      "email-templates",
      "candidate-fields",
      "interview-templates",
      "applicability",
      "scheduling-settings",
      "labels",
      "sla-thresholds",
      "policy-parameters",
      "governance-policy",
      "diversity-slate",
      "retention-policy",
      "report-digests",
      "learning",
      "pre-joining",
      "welcome-content",
    ],
  },
  {
    heading: "Admin · Org structure",
    keys: [
      "organisation",
      "business-units",
      "job-architecture",
      "comp-bands",
      "panel-pools",
      "lists",
    ],
  },
];

/**
 * Resolve section defs against the item pool: look each key up and return
 * render-ready { heading, items } groups. Visibility (capabilities + modules) is
 * applied client-side by NavGroup / MobileNav, which read the member's
 * capabilities from CapabilitiesProvider; a group left empty renders nothing.
 * Admin-section items are marked `console` (they also need admin.console).
 */
function buildSections(
  defs: NavSection[],
  pool: NavItem[],
  console: boolean,
): { heading?: string; items: NavItem[] }[] {
  const byKey = new Map(pool.map((item) => [item.key, item] as const));
  return defs.map((section) => ({
    heading: section.heading,
    items: section.keys
      .map((key) => byKey.get(key))
      .filter((item): item is NavItem => Boolean(item))
      .map((item) => (console ? { ...item, console: true } : item)),
  }));
}

/** Every nav section (main + admin), unfiltered, in display order. */
export function allNavSections(): { heading?: string; items: NavItem[] }[] {
  return [
    ...buildSections(MAIN_NAV_SECTIONS, MAIN_NAV, false),
    ...buildSections(ADMIN_NAV_SECTIONS, ADMIN_NAV, true),
  ];
}

export interface AppShellUser {
  label: string;
  /** Platform-default role label (server-rendered fallback). */
  role?: string;
  /** PC-23 — the role KEY, so the chip can show the tenant's display label. */
  roleKey?: string;
}

export interface AppShellProps {
  title: string;
  /**
   * @deprecated C2-F1 — the nav gates on the member's capabilities
   * (CapabilitiesProvider), not on this flag. Kept so the ~150 call sites keep
   * compiling; it no longer affects what the sidebar shows.
   */
  isAdmin?: boolean;
  /**
   * The session's base roles. C2-F1: no longer a nav gate (the nav reads
   * capabilities) — only the onboarding journey's persona greeting uses it.
   */
  roles?: string[];
  active?: PortalNavKey;
  user: AppShellUser;
  /** Page-level actions rendered on the right of the page-header row. */
  actions?: ReactNode;
  /** Opt out of the default scroll wrapper for full-height / two-pane pages. */
  fill?: boolean;
  children: ReactNode;
}

/** The sidebar brand block — the frame only.
 * DESIGN-05: the one place a gradient is permitted (a near-tonal dark wash on
 * the brand header), per the restraint rules.
 *
 * BRAND-1: what sits INSIDE the frame is now tenant-resolved (BrandWordmark) —
 * the signed-in tenant's logo + display name when they have configured
 * branding, and the HireOps glyph + wordmark exactly as before when they
 * haven't. The branding itself is resolved once per request in app/layout.tsx
 * and delivered via TenantBrandingProvider; AppShell deliberately does not
 * fetch it, because this module is also compiled into the client bundle
 * (OnboardingJourney imports the nav constants from here) and must stay free
 * of server-only imports. */
function Wordmark() {
  return (
    <div className="flex items-center gap-2.5 border-b border-sidebar-border bg-sidebar-brand px-4 py-[1.15rem]">
      <BrandWordmark />
    </div>
  );
}

function UserChip({ user, roles }: { user: AppShellUser; roles: string[] }) {
  const initial = (user.label.trim()[0] ?? "?").toUpperCase();
  return (
    <div className="border-t border-sidebar-border p-3">
      <div className="flex items-center gap-2.5 px-2 py-1.5">
        <span
          aria-hidden
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sidebar-elevated text-sm font-medium text-sidebar-fg"
        >
          {initial}
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-sidebar-fg">{user.label}</p>
          {user.role || user.roleKey ? (
            <p className="truncate text-xs text-sidebar-fg-muted">
              <RoleName role={user.roleKey} fallback={user.role} />
            </p>
          ) : null}
        </div>
      </div>
      <a
        href="/logout"
        className="mt-1 flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-sidebar-fg-muted transition-colors hover:bg-sidebar-elevated hover:text-sidebar-fg"
      >
        <span className="shrink-0 opacity-80">
          <IconSignOut />
        </span>
        Sign out
      </a>
      {/* ONBOARD-1: the onboarding journey renders its own inline "Take the
          tour" trigger here and portals its modal to document.body. */}
      <OnboardingJourney roles={roles} userLabel={user.label} />
    </div>
  );
}

function Sidebar({
  active,
  user,
  roles,
}: {
  active?: PortalNavKey;
  user: AppShellUser;
  roles: string[];
}) {
  return (
    <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-fg lg:flex">
      <Wordmark />
      <div className="flex-1 overflow-y-auto pb-4">
        {allNavSections().map((section, i) => (
          <NavGroup
            key={section.heading ?? `main-${i}`}
            heading={section.heading}
            items={section.items}
            active={active}
          />
        ))}
      </div>
      <UserChip user={user} roles={roles} />
    </aside>
  );
}

/** The shared page-header row (title + optional actions), used by both the
 * live shell and the skeleton so the two are pixel-consistent. */
function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-4 border-b border-neutral-200 bg-white px-4 py-4 shadow-1 lg:px-8">
      <h1 className="text-lg font-semibold tracking-tight text-neutral-900 lg:text-xl">{title}</h1>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export function AppShell({
  title,
  roles = [],
  active,
  user,
  actions,
  fill = false,
  children,
}: AppShellProps) {
  // Mobile bottom-bar: every destination, flattened from the same grouped
  // sections as the sidebar so the order matches. MobileNav drops what the
  // member can't see (capabilities + modules), then puts the first four visible
  // in the tab bar and the rest under "More".
  const mobileItems = allNavSections().flatMap((s) => s.items);

  // IRIS-A2: the "Ask Iris" launcher is composed into the page-header actions
  // (page-level `actions` are preserved alongside it), and IrisProvider wraps
  // the whole shell so the drawer can read the current page context. The
  // launcher/drawer are a client island — AppShell stays a server component.
  return (
    <IrisProvider>
      <div className="flex h-screen overflow-hidden bg-neutral-50 text-neutral-900">
        <Sidebar active={active} user={user} roles={roles} />
        <div className="flex min-w-0 flex-1 flex-col">
          <PageHeader
            title={title}
            actions={
              <>
                {actions}
                <IrisLauncher />
              </>
            }
          />
          {/* pb-16 clears the fixed mobile bottom bar; removed at lg where the bar is hidden. */}
          {fill ? (
            <div className="flex min-h-0 flex-1 flex-col pb-16 lg:pb-0">{children}</div>
          ) : (
            <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">
              {children}
              <PlatformFooter className="mt-10" />
            </main>
          )}
        </div>
        <MobileNav items={mobileItems} active={active} user={user} />
      </div>
    </IrisProvider>
  );
}

/**
 * AppShellSkeleton — the loading.tsx counterpart. Renders the same shell chrome
 * (identical sidebar width + wordmark + page-header dimensions) with a skeletal
 * nav and user chip, so a client-side navigation swaps only the body content
 * rather than flashing the whole frame. No session needed — it never reveals
 * role-gated nav.
 */
export function AppShellSkeleton({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-screen overflow-hidden bg-neutral-50 text-neutral-900">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-fg lg:flex">
        <Wordmark />
        <div className="flex-1 space-y-2 px-6 py-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-8 animate-pulse rounded-md bg-sidebar-elevated" />
          ))}
        </div>
        <div className="border-t border-sidebar-border p-3">
          <div className="h-10 animate-pulse rounded-md bg-sidebar-elevated" />
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <PageHeader title={title} />
        <main className="min-h-0 flex-1 overflow-y-auto pb-16 lg:pb-0">
          {children}
          <PlatformFooter className="mt-10" />
        </main>
      </div>
      {/* Skeletal mobile bottom bar — mirrors the live shell's tab bar. */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-stretch border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5 py-3">
            <div className="h-5 w-5 animate-pulse rounded bg-sidebar-elevated" />
            <div className="h-2 w-8 animate-pulse rounded bg-sidebar-elevated" />
          </div>
        ))}
      </div>
    </div>
  );
}
