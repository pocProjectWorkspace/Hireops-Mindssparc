import { eq, inArray } from "drizzle-orm";
import { db as poolDb, tenantUserMemberships, users } from "@hireops/db";

/**
 * Display names for tenant memberships, read through the service pool.
 *
 * public.users RLS lets a signed-in user read only their OWN row
 * (users_self_select). Queries that join users.displayName through the
 * tenant-scoped connection therefore get null for every colleague, and the
 * UI falls back to "member" / "Panellist" (D-29, D-42, N-04).
 *
 * Only pass membership ids the caller has already read through its own
 * tenant-scoped (RLS) query, so this exposes nothing beyond the names of
 * people on records the caller can already see.
 */
export async function displayNamesForMemberships(
  membershipIds: ReadonlyArray<string | null | undefined>,
): Promise<Map<string, string>> {
  const ids = [...new Set(membershipIds.filter((x): x is string => !!x))];
  const out = new Map<string, string>();
  if (ids.length === 0) return out;
  const rows = await poolDb
    .select({ membershipId: tenantUserMemberships.id, name: users.displayName })
    .from(tenantUserMemberships)
    .innerJoin(users, eq(users.id, tenantUserMemberships.userId))
    .where(inArray(tenantUserMemberships.id, ids));
  for (const r of rows) if (r.name) out.set(r.membershipId, r.name);
  return out;
}
