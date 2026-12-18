/**
 * Sourcing brief per requisition (SRC-A1): the pure parts.
 *
 * NO DATABASE. The module under test imports @hireops/db, which only needs a
 * DATABASE_URL to exist, so run this with a dummy one:
 *   DATABASE_URL=postgres://x:y@127.0.0.1:1/x npx vitest run test/requisition-sourcing-brief-units.test.ts
 */
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { sourcingSpecSchema } from "@hireops/api-types";
import {
  buildSourcingSpecPrompt,
  protectedTermsError,
  type BuildSourcingSpecPromptInput,
} from "../src/lib/requisition-sourcing-brief";

const base: BuildSourcingSpecPromptInput = {
  roleTitle: "Accounts Payable Analyst",
  level: "IN11",
  jdText: "Process vendor invoices in SAP and reconcile vendor statements.",
  skills: [
    { skillName: "Accounts payable", isRequired: true, minYearsExperience: 2 },
    { skillName: "Ariba", isRequired: false, minYearsExperience: null },
  ],
  locations: ["Pune"],
  locationType: "hybrid",
};

describe("buildSourcingSpecPrompt", () => {
  it("grounds the draft in the title, skills, location and JD text", () => {
    const { user } = buildSourcingSpecPrompt(base);
    expect(user).toContain("- Title: Accounts Payable Analyst");
    expect(user).toContain("- Level: IN11");
    expect(user).toContain("- Location: Pune");
    expect(user).toContain("- Work mode: hybrid");
    expect(user).toContain("  - Accounts payable (must-have, at least 2 years)");
    expect(user).toContain("  - Ariba (nice-to-have)");
    expect(user).toContain("Process vendor invoices in SAP");
  });

  it("says plainly what is not given instead of inventing it", () => {
    const { user } = buildSourcingSpecPrompt({
      ...base,
      level: null,
      jdText: "   ",
      skills: [],
      locations: [],
      locationType: null,
    });
    expect(user).toContain("- Level: (not specified)");
    expect(user).toContain("- Location: (not specified)");
    expect(user).toContain("  (none specified)");
    expect(user).not.toContain("JOB DESCRIPTION — text");
  });

  it("caps the JD text", () => {
    const { user } = buildSourcingSpecPrompt({ ...base, jdText: "x".repeat(10_000) });
    expect(user).toContain("x".repeat(4000));
    expect(user).not.toContain("x".repeat(4001));
  });

  it("forbids protected characteristics and asks for JSON only", () => {
    const { system } = buildSourcingSpecPrompt(base);
    for (const word of [
      "age",
      "gender",
      "marital",
      "religion",
      "caste",
      "nationality",
      "disability",
      "pregnancy",
    ]) {
      expect(system).toContain(word);
    }
    expect(system).toContain("JSON object only");
    expect(system).toContain("not contacting anyone");
  });
});

describe("protectedTermsError", () => {
  it("is a BAD_REQUEST naming the words", () => {
    const err = protectedTermsError(["young", "female"]);
    expect(err.code).toBe("BAD_REQUEST");
    expect(err.message).toContain('"young", "female"');
    expect(err.message).toContain("Remove them");
    expect(protectedTermsError(["young"]).message).toContain("Remove it");
  });
});

describe("structured-output schema", () => {
  it("converts to JSON schema with no extra properties allowed", () => {
    const json = z.toJSONSchema(sourcingSpecSchema, { target: "draft-2020-12" }) as {
      additionalProperties?: unknown;
      required?: string[];
    };
    expect(json.additionalProperties).toBe(false);
    expect(json.required).toEqual(
      expect.arrayContaining(["titles", "mustHaveSkills", "minYears", "noticePeriodDaysMax"]),
    );
  });
});
