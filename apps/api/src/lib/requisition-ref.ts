/**
 * The ONE requisition ID shown and searched everywhere (Solenis track everything
 * by it): the Workday requisition ID the requisition was imported with
 * (e.g. JR-260452, R0024651), else a short code derived from the uuid
 * (REQ-XXXXXX, the first 6 hex of md5(id) — stable and distinct).
 *
 * The Workday ID lives on the import transition's metadata (there is no column
 * for it); the SQL and TS forms below must agree.
 */
import { createHash } from "node:crypto";
import { sql, type SQL, type AnyColumn } from "drizzle-orm";

/** SQL expression for the requisition ID of the requisition whose id is `idCol`. */
export function requisitionRefSql(idCol: AnyColumn | SQL): SQL<string> {
  return sql<string>`COALESCE(
    -- Only the ID token: some Workday exports put "R0024651 Product
    -- Coordinator I (Open)" in the ID column.
    (SELECT split_part(btrim(t.metadata->>'workdayJobRequisitionId'), ' ', 1)
       FROM public.requisition_state_transitions t
      WHERE t.requisition_id = ${idCol}
        AND t.metadata ? 'workdayJobRequisitionId'
      ORDER BY t.transitioned_at
      LIMIT 1),
    'REQ-' || upper(substr(md5(${idCol}::text), 1, 6))
  )`;
}

/** The REQ-XXXXXX fallback in TS (when no Workday ID is known). */
export function fallbackRequisitionRef(id: string): string {
  return `REQ-${createHash("md5").update(id).digest("hex").slice(0, 6).toUpperCase()}`;
}
