/**
 * Public job feed (DEMO-SOURCES) — the XML a job board pulls to list a
 * tenant's open roles. One unauthenticated route:
 *
 *   GET /api/job-feeds/:tenantSlug.xml?board=<channel>
 *     Every requisition that is public and in an accepting status, in the
 *     common job-feed shape (Indeed / Naukri style: <source><job>…</job>).
 *     Each job's <url> is the public apply page carrying `?src=<board>`, so an
 *     application that arrives through the board is attributed to it.
 *
 * Only data already on the public apply page is exposed (title, location,
 * JD text, posting date) — no internal ids beyond the public slug, no
 * compensation, no hiring-manager names. A tenant that is not active, or a
 * slug that does not exist, answers an empty feed rather than a 404, so the
 * route cannot be used to probe which tenants exist.
 */

import { Hono } from "hono";
import { sql as poolSql } from "@hireops/db";
import { loadAcceptingStatuses } from "../lib/policy-parameters";

export const jobFeedRoutes = new Hono();

const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const BOARD_RE = /^[a-z0-9_]{1,40}$/;

function xmlEscape(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function cdata(s: string): string {
  return `<![CDATA[${s.replace(/]]>/g, "]]]]><![CDATA[>")}]]>`;
}

function portalBase(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3002").replace(/\/$/, "");
}

jobFeedRoutes.get("/:file", async (c) => {
  const file = c.req.param("file");
  const tenantSlug = file.endsWith(".xml") ? file.slice(0, -4) : file;
  const boardParam = c.req.query("board");
  const board = boardParam && BOARD_RE.test(boardParam) ? boardParam : null;

  let jobs: {
    publicSlug: string;
    title: string;
    city: string | null;
    jdText: string;
    postedAt: Date | string | null;
    employmentType: string | null;
  }[] = [];
  let publisher = "";

  if (SLUG_RE.test(tenantSlug)) {
    const [tenant] = await poolSql<{ id: string; displayName: string }[]>`
      SELECT id, display_name AS "displayName" FROM public.tenants
      WHERE slug = ${tenantSlug} AND status = 'active'
    `;
    if (tenant) {
      publisher = tenant.displayName;
      const accepting = [...(await loadAcceptingStatuses(tenant.id))];
      jobs = await poolSql<typeof jobs>`
        SELECT r.public_slug AS "publicSlug", p.title, p.primary_location AS city,
               jd.jd_text AS "jdText", r.posted_at AS "postedAt", p.employment_type AS "employmentType"
        FROM public.requisitions r
        JOIN public.positions p ON p.id = r.position_id AND p.tenant_id = r.tenant_id
        JOIN public.jd_versions jd ON jd.id = r.jd_version_id AND jd.tenant_id = r.tenant_id
        WHERE r.tenant_id = ${tenant.id}
          AND r.is_public
          AND r.status = ANY(${accepting})
          AND (r.expires_at IS NULL OR r.expires_at > now())
        ORDER BY r.posted_at DESC NULLS LAST
        LIMIT 500
      `;
    }
  }

  const base = portalBase();
  const items = jobs
    .map((j) => {
      const url = `${base}/t/${tenantSlug}/apply/${j.publicSlug}${board ? `?src=${board}` : ""}`;
      return [
        "  <job>",
        `    <title>${cdata(j.title)}</title>`,
        `    <date>${cdata(new Date(j.postedAt ?? Date.now()).toUTCString())}</date>`,
        `    <referencenumber>${cdata(j.publicSlug)}</referencenumber>`,
        `    <url>${cdata(url)}</url>`,
        `    <company>${cdata(publisher)}</company>`,
        `    <city>${cdata(j.city ?? "")}</city>`,
        `    <country>${cdata("IN")}</country>`,
        `    <jobtype>${cdata(j.employmentType ?? "Full-time")}</jobtype>`,
        `    <description>${cdata(j.jdText)}</description>`,
        "  </job>",
      ].join("\n");
    })
    .join("\n");

  const body = [
    '<?xml version="1.0" encoding="utf-8"?>',
    "<source>",
    `  <publisher>${xmlEscape(publisher)}</publisher>`,
    `  <publisherurl>${xmlEscape(base)}</publisherurl>`,
    `  <lastBuildDate>${xmlEscape(new Date().toUTCString())}</lastBuildDate>`,
    items,
    "</source>",
    "",
  ].join("\n");

  return c.body(body, 200, {
    "Content-Type": "application/xml; charset=utf-8",
    "Cache-Control": "public, max-age=300",
  });
});
