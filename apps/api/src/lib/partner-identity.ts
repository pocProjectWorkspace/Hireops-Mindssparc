/**
 * Resolve a signed-in human's PARTNER identity (PARTNER-01).
 *
 * Extracted from partnerProcedure (trpc-core.ts) unchanged so the partner
 * bulk CV upload route (SRC-A4, a REST endpoint, not tRPC) authenticates a
 * partner by exactly the same rule. See partnerProcedure for the why: a
 * partner-only JWT has a verified `sub` but no `tid`/`roles`, so the tenant
 * comes from partner_users, read on the service-role pool, and the tenant-
 * bound transaction runs with SYNTHETIC claims ({sub, tid, tenant_slug,
 * roles:[partner_role]}).
 *
 * Refusals (callers map them: tRPC → FORBIDDEN with the reason as message,
 * REST → 403):
 *   - no active partner_users row        → 'not_a_partner_account'
 *   - the hiring tenant is not active    → TENANT_SUSPENDED_ERROR
 *   - the `partner_portal` module is off → 'module_disabled:partner_portal'
 */

import type { JwtClaims, sql as poolSql } from "@hireops/db";
import { MODULE_DISABLED_ERROR_PREFIX, TENANT_SUSPENDED_ERROR } from "@hireops/api-types";
import { isModuleEnabled } from "./platform/tenant-access";

/**
 * Resolved partner context, attached to ctx by partnerProcedure. Mirrors
 * how protectedProcedure guarantees ctx.db, but here we ALSO carry the
 * partner org + role + identity because a partner-only JWT can't.
 */
export interface PartnerContext {
  partnerUserId: string;
  partnerOrgId: string;
  tenantId: string;
  role: string;
  displayName: string;
  email: string;
  orgName: string;
  tenantDisplayName: string;
}

export type PartnerIdentityResult =
  | { ok: true; partner: PartnerContext; claims: JwtClaims }
  | { ok: false; reason: string };

export async function resolvePartnerIdentity(
  sql: typeof poolSql,
  userId: string,
): Promise<PartnerIdentityResult> {
  // Service-role lookup (RLS-bypassing): find the active partner identity by
  // auth user id. Joins tenants (must be active) + partner_orgs (org name +
  // compound-tenant sanity). LIMIT 1 — (tenant_id, user_id) is unique and a
  // human is partner in at most one tenant per identity in the POC.
  const rows = await sql<
    {
      partner_user_id: string;
      partner_org_id: string;
      tenant_id: string;
      tenant_slug: string;
      role: string;
      full_name: string;
      email: string;
      org_name: string;
      tenant_display_name: string;
      tenant_status: string;
    }[]
  >`
    SELECT pu.id AS partner_user_id, pu.partner_org_id, pu.tenant_id,
           t.slug AS tenant_slug, pu.role::text AS role, pu.full_name, pu.email,
           po.name AS org_name, t.display_name AS tenant_display_name,
           t.status AS tenant_status
    FROM public.partner_users pu
    JOIN public.tenants t ON t.id = pu.tenant_id
    JOIN public.partner_orgs po ON po.id = pu.partner_org_id AND po.tenant_id = pu.tenant_id
    WHERE pu.user_id = ${userId} AND pu.active = true
    ORDER BY (t.status = 'active') DESC
    LIMIT 1
  `;
  const p = rows[0];
  if (!p) {
    return { ok: false, reason: "not_a_partner_account" };
  }
  // C1-F10 (D3): the partner exists but their hiring organisation is not
  // active — refuse with the lifecycle reason rather than "not a partner".
  if (p.tenant_status !== "active") {
    return { ok: false, reason: TENANT_SUSPENDED_ERROR };
  }
  // C1-F10 (D4): the whole partner API is the `partner_portal` module.
  if (!(await isModuleEnabled(sql, p.tenant_id, "partner_portal"))) {
    return { ok: false, reason: `${MODULE_DISABLED_ERROR_PREFIX}partner_portal` };
  }

  const claims: JwtClaims = {
    sub: userId,
    tid: p.tenant_id,
    tenant_slug: p.tenant_slug,
    roles: [p.role],
  };
  const partner: PartnerContext = {
    partnerUserId: p.partner_user_id,
    partnerOrgId: p.partner_org_id,
    tenantId: p.tenant_id,
    role: p.role,
    displayName: p.full_name,
    email: p.email,
    orgName: p.org_name,
    tenantDisplayName: p.tenant_display_name,
  };
  return { ok: true, partner, claims };
}
