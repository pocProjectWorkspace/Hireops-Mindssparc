"use client";

import { useState } from "react";
import {
  SOURCING_FOUND_ON,
  SOURCING_FOUND_ON_LABELS,
  type PartnerGetFoundOnCountsOutput,
  type PartnerGetSourcingBriefOutput,
} from "@hireops/api-types";
import { Button, Card } from "@/components/ui";

/**
 * "Search for candidates" on /reqs/<id> (SRC-A2): the requisition's sourcing
 * brief, read-only. The partner recruiter copies the search into their OWN
 * Naukri Resdex or LinkedIn Recruiter account and submits the people they find
 * through the normal Submit flow. HireOps signs in to neither site. The page
 * renders this directly above its existing "Submit candidate" card, so there
 * is no second submit button here.
 *
 * A deliberately small copy of the internal portal's SourcingBriefCard
 * presentation (apps don't import from each other).
 */
export function SourcingSearchSection({
  brief,
  foundOn = null,
}: {
  brief: PartnerGetSourcingBriefOutput;
  /** SRC-A3 — this org's own counts only (the API returns nothing else). */
  foundOn?: PartnerGetFoundOnCountsOutput | null;
}) {
  const { naukri, linkedin } = brief;
  if (!brief.available || (!naukri && !linkedin)) return null;

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold tracking-tight text-neutral-900">
        Search for candidates
      </h2>
      <Card className="flex flex-col gap-5">
        <p className="text-sm text-neutral-600">
          Run this search in your own Naukri or LinkedIn Recruiter account, then submit the people
          you find here. HireOps does not sign in to either site.
        </p>

        {naukri ? (
          <Board
            name="Naukri Resdex"
            keywordsHint="Paste into the keyword box with boolean search on."
            keywords={naukri.keywords}
            filters={[
              [
                "Experience",
                yearsRange(naukri.filters.minExperience, naukri.filters.maxExperience),
              ],
              ["Locations", list(naukri.filters.locations)],
              [
                "Notice period",
                naukri.filters.noticePeriodDaysMax === null
                  ? null
                  : `Up to ${naukri.filters.noticePeriodDaysMax} days`,
              ],
            ]}
          />
        ) : null}

        {linkedin ? (
          <Board
            name="LinkedIn Recruiter"
            keywordsHint="Paste into Keywords."
            keywords={linkedin.keywords}
            filters={[
              ["Job titles", list(linkedin.titles)],
              ["Locations", list(linkedin.locations)],
              [
                "Years of experience",
                yearsRange(linkedin.yearsOfExperience.min, linkedin.yearsOfExperience.max),
              ],
              ["Companies", list(linkedin.companies)],
              ["Exclude companies", list(linkedin.excludedCompanies)],
            ]}
          />
        ) : null}

        {brief.niceToHaveSkills.length > 0 ? (
          <p className="text-sm text-neutral-600">
            <span className="font-medium text-neutral-800">Also useful:</span>{" "}
            {brief.niceToHaveSkills.join(", ")}
          </p>
        ) : null}

        {foundOn?.available ? (
          <p className="text-sm text-neutral-600">
            <span className="font-medium text-neutral-800">
              You have submitted from these searches:
            </span>{" "}
            {SOURCING_FOUND_ON.map(
              (k) => `${SOURCING_FOUND_ON_LABELS[k]} ${foundOn.counts[k]}`,
            ).join(", ")}
          </p>
        ) : null}
      </Card>
    </section>
  );
}

/** "a, b, c", or null when empty so the line is left out. */
function list(values: readonly string[]): string | null {
  return values.length > 0 ? values.join(", ") : null;
}

/** null when neither end is set, so the line is left out. */
function yearsRange(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  if (min !== null && max !== null) return `${min} to ${max} years`;
  if (min !== null) return `At least ${min} years`;
  return `Up to ${max} years`;
}

function Board({
  name,
  keywordsHint,
  keywords,
  filters,
}: {
  name: string;
  keywordsHint: string;
  keywords: string;
  filters: [string, string | null][];
}) {
  const shown = filters.filter((f): f is [string, string] => f[1] !== null && f[1] !== "");
  return (
    <div className="flex flex-col gap-2">
      <div>
        <h3 className="text-sm font-semibold text-neutral-900">{name}</h3>
        <p className="mt-0.5 text-xs text-neutral-500">{keywordsHint}</p>
      </div>
      {keywords !== "" ? (
        <div className="flex items-start gap-2">
          <textarea
            readOnly
            aria-label={`${name} search keywords`}
            rows={3}
            value={keywords}
            className="w-full resize-none rounded-button border border-neutral-300 bg-neutral-50 px-2 py-1.5 font-mono text-xs text-neutral-900"
          />
          <CopyButton text={keywords} label={`Copy ${name} keywords`} />
        </div>
      ) : null}
      {shown.length > 0 ? (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1 text-sm">
          {shown.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-neutral-500">{label}:</dt>
              <dd className="text-neutral-900">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      size="sm"
      aria-label={label}
      className="shrink-0"
      onClick={() => {
        void navigator.clipboard?.writeText(text).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}
