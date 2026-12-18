/**
 * AIA-TIMER-1 — the lazy timeout finalise, the paths that need no database.
 *
 * NO DATABASE. The module imports @hireops/db, which only needs a
 * syntactically valid DATABASE_URL to load; the `sql` handed in here is a
 * recorder, so any statement the code issues is visible to the assertions.
 */
import { describe, expect, it } from "vitest";
import { finaliseIfTimedOut, type AiInterviewSessionRow } from "../src/lib/ai-interview-session";

type Sql = Parameters<typeof finaliseIfTimedOut>[0];

function recorder(): { sql: Sql; statements: string[] } {
  const statements: string[] = [];
  const fn = (strings: TemplateStringsArray) => {
    statements.push(strings.join("?"));
    return Promise.resolve([]);
  };
  return { sql: fn as unknown as Sql, statements };
}

const MIN = 60_000;

function row(over: Partial<AiInterviewSessionRow>): AiInterviewSessionRow {
  return {
    session_id: "00000000-0000-4000-8000-000000000001",
    tenant_id: "00000000-0000-4000-8000-000000000002",
    interview_id: "00000000-0000-4000-8000-000000000003",
    status: "in_progress",
    questions: [],
    turn_state: { version: 1, answers: [] },
    approved_by_membership_id: null,
    link_token_hash: null,
    started_at: new Date(Date.now() - 31 * MIN),
    submitted_at: null,
    expires_at: new Date(Date.now() + 7 * 24 * 60 * MIN),
    time_limit_minutes: 30,
    timed_out_at: null,
    interview_status: "scheduled",
    interview_mode: "ai_async",
    round_name: "AI assessment",
    candidate_full_name: null,
    company_name: "Co",
    company_branding: null,
    position_title: "Role",
    ...over,
  };
}

describe("finaliseIfTimedOut", () => {
  it("leaves an untimed session alone", async () => {
    const { sql, statements } = recorder();
    const r = row({ time_limit_minutes: null });
    expect(await finaliseIfTimedOut(sql, r)).toBe(r);
    expect(statements).toHaveLength(0);
  });

  it("leaves a session that is not running alone", async () => {
    const { sql, statements } = recorder();
    for (const status of ["issued", "submitted", "expired", "cancelled"]) {
      const r = row({ status });
      expect(await finaliseIfTimedOut(sql, r)).toBe(r);
    }
    expect(statements).toHaveLength(0);
  });

  it("does nothing inside the grace", async () => {
    const { sql, statements } = recorder();
    const r = row({ started_at: new Date(Date.now() - 30 * MIN - 10_000) });
    expect(await finaliseIfTimedOut(sql, r)).toBe(r);
    expect(statements).toHaveLength(0);
  });

  it("leaves it to the link expiry when that came before the deadline", async () => {
    const { sql, statements } = recorder();
    const r = row({ expires_at: new Date(Date.now() - 5 * MIN) });
    expect(await finaliseIfTimedOut(sql, r)).toBe(r);
    expect(statements).toHaveLength(0);
  });

  it("closes a timed-out round with no answers as expired, never submitted", async () => {
    const { sql, statements } = recorder();
    const started = new Date(Date.now() - 40 * MIN);
    const out = await finaliseIfTimedOut(sql, row({ started_at: started }));
    expect(statements).toHaveLength(2);
    expect(statements[0]).toContain("timed_out_at");
    expect(statements[1]).toContain("'expired'");
    expect(statements.join("\n")).not.toContain("'submitted'");
    expect(out.status).toBe("expired");
    expect(out.timed_out_at).toBe(new Date(started.getTime() + 30 * MIN).toISOString());
  });
});
