"use client";

import { useState } from "react";
import {
  findProtectedTerms,
  SOURCING_FOUND_ON,
  SOURCING_FOUND_ON_LABELS,
  sourcingSpecSchema,
  type RequisitionFoundOnCounts,
  type RequisitionSourcingBriefView,
  type SourcingSpec,
} from "@hireops/api-types";
import { Button, Card } from "@/components/ui";
import { useCapabilityFilter } from "@/components/CapabilitiesProvider";
import { trpc } from "@/lib/trpc-client";
import { BulkCvUploadButton } from "./BulkCvUploadDrawer";

/**
 * Source candidates for one role (SRC-A1): AI drafts a search spec from the
 * JD, a recruiter can edit it, and the card shows ready-to-paste searches for
 * Naukri Resdex and LinkedIn Recruiter. The recruiter runs them in their own
 * account; HireOps never signs in to either site.
 */

const fieldCls =
  "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none disabled:bg-neutral-50";

export function SourcingBriefCard({
  requisitionId,
  uploadRoleTitle = null,
}: {
  requisitionId: string;
  /** Set when this user may bulk-upload CVs to the role now (SRC-A3 entry point). */
  uploadRoleTitle?: string | null;
}) {
  const canSee = useCapabilityFilter();
  const allowed = canSee(["candidates.triage"]);
  const q = trpc.getRequisitionSourcingBrief.useQuery(
    { requisitionId },
    { retry: false, enabled: allowed },
  );
  const counts = trpc.getRequisitionFoundOnCounts.useQuery(
    { requisitionId },
    { retry: false, enabled: allowed && q.isSuccess },
  );

  // The module is off for this tenant, or the role doesn't source candidates.
  if (!allowed || q.error?.data?.code === "FORBIDDEN") return null;

  const brief = q.data;
  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-neutral-900">Source candidates</h3>
      <p className="mb-4 text-sm text-neutral-600">
        Run this search in your own Naukri or LinkedIn Recruiter account, then bring the CVs back
        with Upload CVs. HireOps does not sign in to either site.
      </p>
      {q.isLoading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : q.error ? (
        <p className="text-sm text-status-error-700" role="alert">
          {q.error.message}
        </p>
      ) : brief ? (
        <Brief brief={brief} />
      ) : null}
      {uploadRoleTitle ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-neutral-100 pt-4">
          <BulkCvUploadButton requisitionId={requisitionId} roleTitle={uploadRoleTitle} size="sm" />
          <span className="text-xs text-neutral-500">Bring back the CVs you found.</span>
        </div>
      ) : null}
      {counts.data ? <FoundOnCounts data={counts.data} /> : null}
    </Card>
  );
}

/* ───────────────────────────── found-on counts (SRC-A3) ───────────────────────────── */

function FoundOnCounts({ data }: { data: RequisitionFoundOnCounts }) {
  if (data.holders.length === 0) return null;
  return (
    <section className="mt-4 border-t border-neutral-100 pt-4">
      <h4 className="text-sm font-semibold text-neutral-900">Found through these searches</h4>
      <table className="mt-2 w-full text-left text-xs">
        <thead className="text-neutral-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Searched by</th>
            {SOURCING_FOUND_ON.map((k) => (
              <th key={k} className="py-1 pr-3 text-right font-medium">
                {SOURCING_FOUND_ON_LABELS[k]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-neutral-900">
          {data.holders.map((h) => (
            <tr key={h.partnerOrgId ?? "tenant"} className="border-t border-neutral-100">
              <td className="py-1 pr-3">
                {h.holder === "tenant" ? "Your recruiters" : (h.name ?? "Partner")}
              </td>
              {SOURCING_FOUND_ON.map((k) => (
                <td key={k} className="py-1 pr-3 text-right tabular-nums">
                  {h.counts[k]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Brief({ brief }: { brief: RequisitionSourcingBriefView }) {
  const utils = trpc.useUtils();
  const { requisitionId } = brief;
  const [editing, setEditing] = useState<SourcingSpec | null>(null);
  const [confirmRedraft, setConfirmRedraft] = useState(false);

  const onSuccess = (next: RequisitionSourcingBriefView) => {
    utils.getRequisitionSourcingBrief.setData({ requisitionId }, next);
    setEditing(null);
    setConfirmRedraft(false);
  };
  const generate = trpc.generateRequisitionSourcingBrief.useMutation({ onSuccess });
  const save = trpc.saveRequisitionSourcingBrief.useMutation({ onSuccess });
  const busy = generate.isPending || save.isPending;
  const error = generate.error ?? save.error;
  const clearErrors = () => {
    generate.reset();
    save.reset();
  };
  const runGenerate = () => {
    clearErrors();
    generate.mutate({ requisitionId });
  };
  const saved = brief.status === "saved" && brief.spec !== null;

  return (
    <div>
      {editing ? (
        <SpecForm
          initial={editing}
          busy={busy}
          onCancel={() => {
            clearErrors();
            setEditing(null);
          }}
          onSave={(spec) => {
            clearErrors();
            save.mutate({ requisitionId, updatedAt: brief.updatedAt, spec });
          }}
        />
      ) : (
        <>
          {saved ? <Searches brief={brief} /> : null}
          <div className={`flex flex-wrap items-center gap-2 ${saved ? "mt-4" : ""}`}>
            {saved && brief.spec ? (
              <Button
                size="sm"
                variant="secondary"
                disabled={busy}
                onClick={() => {
                  clearErrors();
                  setEditing(brief.spec);
                }}
              >
                Edit search
              </Button>
            ) : null}
            <Button
              size="sm"
              variant={saved ? "ghost" : "primary"}
              disabled={busy || !brief.draftingEnabled}
              onClick={() => (saved ? setConfirmRedraft(true) : runGenerate())}
            >
              {generate.isPending ? "Drafting…" : saved ? "Draft again" : "Draft a search with AI"}
            </Button>
            {saved ? null : (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => {
                  clearErrors();
                  setEditing(emptySpec());
                }}
              >
                Write it myself
              </Button>
            )}
          </div>
          {brief.draftingEnabled ? null : (
            <p className="mt-2 text-xs text-neutral-500">
              AI drafting is switched off. An admin can turn it on in AI settings, or you can write
              the search yourself.
            </p>
          )}
          {confirmRedraft && !busy ? (
            <div
              role="alertdialog"
              aria-label="Confirm new draft"
              className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-neutral-300 px-3 py-2 text-sm"
            >
              <span>This replaces the current search, including any changes you made.</span>
              <Button size="sm" onClick={runGenerate}>
                Replace search
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmRedraft(false)}>
                Cancel
              </Button>
            </div>
          ) : null}
        </>
      )}
      {error ? (
        <p className="mt-2 text-sm text-status-error-700" role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

/* ───────────────────────────── saved searches ───────────────────────────── */

const list = (values: readonly string[]) => (values.length > 0 ? values.join(", ") : "Any");
const yearsRange = (min: number | null, max: number | null) =>
  min === null && max === null
    ? "Any"
    : min !== null && max !== null
      ? `${min} to ${max} years`
      : min !== null
        ? `At least ${min} years`
        : `Up to ${max} years`;

function Searches({ brief }: { brief: RequisitionSourcingBriefView }) {
  const { naukri, linkedin, spec } = brief;
  if (!naukri || !linkedin || !spec) return null;
  return (
    <div className="space-y-5">
      <Board
        name="Naukri Resdex"
        keywordsLabel="Paste into the keyword box with boolean search on"
        keywords={naukri.keywords}
        filters={[
          ["Experience", yearsRange(naukri.filters.minExperience, naukri.filters.maxExperience)],
          ["Locations", list(naukri.filters.locations)],
          [
            "Notice period",
            naukri.filters.noticePeriodDaysMax === null
              ? "Any"
              : `Up to ${naukri.filters.noticePeriodDaysMax} days`,
          ],
        ]}
      />
      <Board
        name="LinkedIn Recruiter"
        keywordsLabel="Paste into Keywords"
        keywords={linkedin.keywords}
        filters={[
          ["Job titles", list(linkedin.titles)],
          ["Locations", list(linkedin.locations)],
          [
            "Years of experience",
            yearsRange(linkedin.yearsOfExperience.min, linkedin.yearsOfExperience.max),
          ],
          ["Companies", list(linkedin.companies)],
          ["Exclude companies", linkedin.excludedCompanies.join(", ") || "None"],
        ]}
      />
      {spec.niceToHaveSkills.length > 0 ? (
        <p className="text-xs text-neutral-600">
          <span className="font-medium text-neutral-700">Nice to have:</span>{" "}
          {spec.niceToHaveSkills.join(", ")}. Not part of the search; use them to choose between the
          results.
        </p>
      ) : null}
    </div>
  );
}

function Board({
  name,
  keywordsLabel,
  keywords,
  filters,
}: {
  name: string;
  keywordsLabel: string;
  keywords: string;
  filters: [string, string][];
}) {
  return (
    <section>
      <h4 className="text-sm font-semibold text-neutral-900">{name}</h4>
      <p className="mt-1 text-xs text-neutral-500">{keywordsLabel}</p>
      <div className="mt-1 flex items-start gap-2">
        <textarea
          readOnly
          aria-label={`${name} search keywords`}
          rows={3}
          value={keywords}
          className="w-full resize-none rounded-md border border-neutral-300 bg-neutral-50 px-2 py-1.5 font-mono text-xs text-neutral-900"
        />
        <CopyButton text={keywords} label={`Copy ${name} keywords`} />
      </div>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-xs">
        {filters.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-neutral-500">{label}:</dt>
            <dd className="text-neutral-900">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="shrink-0 rounded-md border border-neutral-300 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/* ───────────────────────────── the edit form ───────────────────────────── */

function emptySpec(): SourcingSpec {
  return {
    titles: [],
    mustHaveSkills: [],
    niceToHaveSkills: [],
    minYears: null,
    maxYears: null,
    locations: [],
    targetCompanies: [],
    excludedCompanies: [],
    noticePeriodDaysMax: null,
  };
}

const splitList = (raw: string) =>
  raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s !== "");

/** One skill per line: "Accounts payable: AP, P2P". */
const skillsToText = (spec: SourcingSpec) =>
  spec.mustHaveSkills
    .map((s) => (s.synonyms.length > 0 ? `${s.name}: ${s.synonyms.join(", ")}` : s.name))
    .join("\n");
const textToSkills = (raw: string) =>
  raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => {
      const at = line.indexOf(":");
      return at < 0
        ? { name: line, synonyms: [] }
        : { name: line.slice(0, at).trim(), synonyms: splitList(line.slice(at + 1)) };
    });

/** "" = no limit; undefined = not a whole number. */
function parseWhole(raw: string): number | null | undefined {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 ? n : undefined;
}

function SpecForm({
  initial,
  busy,
  onCancel,
  onSave,
}: {
  initial: SourcingSpec;
  busy: boolean;
  onCancel: () => void;
  onSave: (spec: SourcingSpec) => void;
}) {
  const [titles, setTitles] = useState(initial.titles.join(", "));
  const [skills, setSkills] = useState(skillsToText(initial));
  const [niceToHave, setNiceToHave] = useState(initial.niceToHaveSkills.join(", "));
  const [minYears, setMinYears] = useState(String(initial.minYears ?? ""));
  const [maxYears, setMaxYears] = useState(String(initial.maxYears ?? ""));
  const [locations, setLocations] = useState(initial.locations.join(", "));
  const [target, setTarget] = useState(initial.targetCompanies.join(", "));
  const [excluded, setExcluded] = useState(initial.excludedCompanies.join(", "));
  const [notice, setNotice] = useState(String(initial.noticePeriodDaysMax ?? ""));

  const numbers = {
    minYears: parseWhole(minYears),
    maxYears: parseWhole(maxYears),
    noticePeriodDaysMax: parseWhole(notice),
  };
  const parsed =
    numbers.minYears === undefined ||
    numbers.maxYears === undefined ||
    numbers.noticePeriodDaysMax === undefined
      ? null
      : sourcingSpecSchema.safeParse({
          titles: splitList(titles),
          mustHaveSkills: textToSkills(skills),
          niceToHaveSkills: splitList(niceToHave),
          minYears: numbers.minYears,
          maxYears: numbers.maxYears,
          locations: splitList(locations),
          targetCompanies: splitList(target),
          excludedCompanies: splitList(excluded),
          noticePeriodDaysMax: numbers.noticePeriodDaysMax,
        });
  const spec = parsed?.success ? parsed.data : null;
  const banned = spec ? findProtectedTerms(spec) : [];
  const problem =
    parsed === null
      ? "Years and notice period must be whole numbers, or left empty."
      : !parsed.success
        ? (parsed.error.issues[0]?.message ?? "Check the fields above.")
        : banned.length > 0
          ? `Remove ${banned.map((t) => `"${t}"`).join(", ")}. A search can't pick people by age, gender, marital status, religion, caste, nationality, disability or pregnancy.`
          : null;

  const text = (
    label: string,
    value: string,
    set: (v: string) => void,
    hint = "Separate with commas.",
  ) => (
    <label className="block text-xs text-neutral-600">
      <span className="mb-1 block">{label}</span>
      <input
        type="text"
        value={value}
        disabled={busy}
        onChange={(e) => set(e.target.value)}
        className={`${fieldCls} w-full`}
      />
      <span className="mt-0.5 block text-neutral-500">{hint}</span>
    </label>
  );
  const number = (label: string, value: string, set: (v: string) => void) => (
    <label className="text-xs text-neutral-600">
      <span className="mb-1 block">{label}</span>
      <input
        type="number"
        min={0}
        value={value}
        placeholder="Any"
        disabled={busy}
        onChange={(e) => set(e.target.value)}
        className={`${fieldCls} w-28`}
      />
    </label>
  );

  return (
    <div className="space-y-3">
      {text(
        "Job titles",
        titles,
        setTitles,
        "The role's title first, then other titles for the same job. Separate with commas.",
      )}
      <label className="block text-xs text-neutral-600">
        <span className="mb-1 block">Must-have skills</span>
        <textarea
          rows={5}
          value={skills}
          disabled={busy}
          onChange={(e) => setSkills(e.target.value)}
          placeholder={"Accounts payable: AP, P2P\nSAP"}
          className={`${fieldCls} w-full`}
        />
        <span className="mt-0.5 block text-neutral-500">
          One skill per line. Add other names for it after a colon, separated by commas.
        </span>
      </label>
      {text("Nice-to-have skills", niceToHave, setNiceToHave)}
      <div className="flex flex-wrap gap-3">
        {number("Experience from (years)", minYears, setMinYears)}
        {number("Experience up to (years)", maxYears, setMaxYears)}
        {number("Notice period up to (days)", notice, setNotice)}
      </div>
      {text("Locations", locations, setLocations)}
      {text("Companies to look in", target, setTarget)}
      {text("Companies to leave out", excluded, setExcluded)}
      {problem ? <p className="text-xs text-status-error-700">{problem}</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          disabled={busy || spec === null || banned.length > 0}
          onClick={() => spec && onSave(spec)}
        >
          {busy ? "Saving…" : "Save search"}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
