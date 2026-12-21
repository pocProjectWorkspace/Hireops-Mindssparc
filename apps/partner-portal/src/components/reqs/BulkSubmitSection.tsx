"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  PARTNER_CONSENT_VERSION,
  partnerOwnershipAttestation,
  SOURCING_FOUND_ON,
  SOURCING_FOUND_ON_LABELS,
  isSourcingFoundOn,
  type PartnerBulkCvUploadResponse,
  type PartnerBulkItemResult,
  type PartnerClaimTerms,
} from "@hireops/api-types";
import { trpc } from "@/lib/trpc-client";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";
import { Badge, Button, Card, type BadgeTone } from "@/components/ui";
import { PartnerConsentStatement } from "@/components/submit/SubmitCandidateForm";

/**
 * SRC-A4 — "Submit several CVs" on an assigned requisition. A Naukri Resdex /
 * LinkedIn Recruiter export is many CVs; this sends them in one go.
 *
 * Files go to POST /api/upload/partner-bulk-cv in a few small requests (the
 * first creates the batch and carries the consent + ownership attestation —
 * the same two statements, same wording and same PARTNER_CONSENT_VERSION as
 * the single Submit form — and the optional "Found on"). The API then reads
 * each CV for the candidate's contact details and runs the single-submission
 * rules on it; this panel polls partnerGetBulkCvBatch for a result per file.
 *
 * Hidden when the tenant does not have the sourcing module
 * (partnerListBulkCvBatches → available: false).
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/trpc$/, "") ??
  "http://localhost:3001";

const ACCEPT = ".pdf,.docx,.zip,application/pdf,application/zip";

const CHUNK_MAX_FILES = 10;
const CHUNK_MAX_BYTES = 40 * 1024 * 1024;

const RESULT_META: Record<PartnerBulkItemResult, { tone: BadgeTone; label: string }> = {
  pending: { tone: "neutral", label: "In progress" },
  submitted: { tone: "success", label: "Submitted" },
  already_yours: { tone: "info", label: "Already yours" },
  duplicate: { tone: "warning", label: "Duplicate" },
  refused: { tone: "error", label: "Not submitted" },
  unreadable: { tone: "error", label: "Could not read" },
};

const UPLOAD_ERROR_LABEL: Record<string, string> = {
  unauthorized: "Your session expired. Sign in again.",
  forbidden: "You can't submit CVs for this role.",
  requisition_not_assigned: "This role is no longer assigned to your organisation.",
  requisition_not_accepting: "This role is not accepting candidates.",
  consent_required: "Confirm the consent statement first.",
  ownership_acknowledgement_required: "Confirm the ownership statement first.",
  invalid_consent_version: "Reload the page and try again.",
  invalid_found_on: "Choose where these CVs were found, or 'Not from a search'.",
  too_many_files: "That is more files than one batch allows.",
  no_files: "No files selected.",
  batch_not_found: "That batch could not be found. Start a new one.",
};

async function authHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}

function chunkFiles(files: File[]): File[][] {
  const chunks: File[][] = [];
  let cur: File[] = [];
  let bytes = 0;
  for (const f of files) {
    if (cur.length > 0 && (cur.length >= CHUNK_MAX_FILES || bytes + f.size > CHUNK_MAX_BYTES)) {
      chunks.push(cur);
      cur = [];
      bytes = 0;
    }
    cur.push(f);
    bytes += f.size;
  }
  if (cur.length > 0) chunks.push(cur);
  return chunks;
}

function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(0)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

export function BulkSubmitSection({
  requisitionId,
  roleTitle,
  tenantName,
  claimTerms,
}: {
  requisitionId: string;
  roleTitle: string;
  tenantName: string;
  claimTerms: PartnerClaimTerms;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [consentAttested, setConsentAttested] = useState(false);
  const [ownershipAcknowledged, setOwnershipAcknowledged] = useState(false);
  const [foundOn, setFoundOn] = useState("");
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);

  const list = trpc.partnerListBulkCvBatches.useQuery({ requisitionId }, { retry: false });
  const batch = trpc.partnerGetBulkCvBatch.useQuery(
    { batchId: batchId ?? "" },
    {
      enabled: batchId !== null,
      retry: false,
      // Refresh while any file is still waiting or being read.
      refetchInterval: (q) => (q.state.data && q.state.data.batch.done ? false : 3000),
    },
  );

  const done = batch.data?.batch.done ?? false;
  useEffect(() => {
    if (done) void list.refetch();
    // Deliberately keyed on `done` alone: refetch once, on completion.
  }, [done]);

  const totalBytes = useMemo(() => files.reduce((n, f) => n + f.size, 0), [files]);

  if (!list.data?.available) return null;
  const { maxFilesPerBatch, maxFileBytes } = list.data;
  const attested = consentAttested && ownershipAcknowledged;

  function addFiles(incoming: FileList | null) {
    if (!incoming) return;
    const picked = Array.from(incoming);
    if (picked.length === 0) return;
    setError(null);
    setFiles((prev) => {
      const seen = new Set(prev.map((f) => `${f.name}:${f.size}`));
      return [...prev, ...picked.filter((f) => !seen.has(`${f.name}:${f.size}`))];
    });
  }

  function onPick(e: ChangeEvent<HTMLInputElement>) {
    addFiles(e.target.files);
    e.target.value = "";
  }

  function startNewBatch() {
    setBatchId(null);
    setFiles([]);
    setConsentAttested(false);
    setOwnershipAcknowledged(false);
    setFoundOn("");
    setError(null);
  }

  async function upload() {
    if (files.length === 0) return;
    if (!batchId && !attested) {
      setError("Confirm both statements before submitting.");
      return;
    }
    if (files.length > maxFilesPerBatch) {
      setError(`Choose at most ${maxFilesPerBatch} files for one batch.`);
      return;
    }
    setError(null);
    const chunks = chunkFiles(files);
    setUploading({ done: 0, total: chunks.length });
    let current = batchId;
    try {
      for (let i = 0; i < chunks.length; i++) {
        const fd = new FormData();
        fd.append("requisitionId", requisitionId);
        if (current) fd.append("batchId", current);
        else {
          fd.append("consentAttested", consentAttested ? "true" : "false");
          fd.append("ownershipAcknowledged", ownershipAcknowledged ? "true" : "false");
          fd.append("consentVersion", PARTNER_CONSENT_VERSION);
          if (isSourcingFoundOn(foundOn)) fd.append("foundOn", foundOn);
        }
        for (const f of chunks[i] ?? []) fd.append("files", f, f.name);
        const res = await fetch(`${API_BASE}/api/upload/partner-bulk-cv`, {
          method: "POST",
          headers: await authHeaders(),
          body: fd,
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          const code = body.error ?? `http_${res.status}`;
          throw new Error(UPLOAD_ERROR_LABEL[code] ?? `Upload failed (${code})`);
        }
        const json = (await res.json()) as PartnerBulkCvUploadResponse;
        current = json.batchId;
        setBatchId(json.batchId);
        setUploading({ done: i + 1, total: chunks.length });
      }
      setFiles([]);
      await list.refetch();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(null);
    }
  }

  const counts = batch.data?.batch.counts;
  const processed = counts ? counts.total - counts.pending : 0;
  const pct = counts && counts.total > 0 ? Math.round((processed / counts.total) * 100) : 0;

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-neutral-900">Submit several CVs</p>
          <p className="mt-0.5 text-sm text-neutral-500">
            Upload up to {maxFilesPerBatch} CVs at once, for example from a search export. Each one
            is checked the same way as a single submission.
          </p>
        </div>
        {!open ? (
          <Button variant="secondary" onClick={() => setOpen(true)}>
            Submit several CVs
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="flex flex-col gap-4">
          {!batchId || files.length > 0 || uploading ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => inputRef.current?.click()}
                  disabled={uploading !== null}
                >
                  Choose files
                </Button>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={ACCEPT}
                  className="hidden"
                  onChange={onPick}
                />
                <span className="text-sm text-neutral-500">
                  {files.length > 0
                    ? `${files.length} ${files.length === 1 ? "file" : "files"} selected · ${formatBytes(totalBytes)}`
                    : `PDF or DOCX, or a .zip of them. Up to ${formatBytes(maxFileBytes)} per file.`}
                </span>
                {files.length > 0 ? (
                  <button
                    type="button"
                    className="text-sm text-neutral-600 underline"
                    onClick={() => setFiles([])}
                    disabled={uploading !== null}
                  >
                    Clear
                  </button>
                ) : null}
              </div>

              {!batchId ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="bulk-found-on" className="text-sm font-medium text-neutral-700">
                      Found on (optional)
                    </label>
                    <select
                      id="bulk-found-on"
                      value={foundOn}
                      onChange={(e) => setFoundOn(e.target.value)}
                      disabled={uploading !== null}
                      className="min-h-[44px] w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-base text-neutral-900 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500 sm:max-w-xs"
                    >
                      <option value="">Not from a search</option>
                      {SOURCING_FOUND_ON.map((k) => (
                        <option key={k} value={k}>
                          {SOURCING_FOUND_ON_LABELS[k]}
                        </option>
                      ))}
                    </select>
                    <p className="text-sm text-neutral-500">
                      Where you found these CVs, if they came from a search on your own account.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <p className="text-sm font-semibold text-neutral-800">
                      Consent &amp; ownership (applies to every CV in this batch)
                    </p>
                    <label
                      htmlFor="bulk-consent"
                      className="flex items-start gap-3 text-sm text-neutral-700"
                    >
                      <input
                        id="bulk-consent"
                        type="checkbox"
                        checked={consentAttested}
                        onChange={(e) => setConsentAttested(e.target.checked)}
                        disabled={uploading !== null}
                        className="mt-1 h-5 w-5 shrink-0 rounded border-neutral-300 text-brand-600 focus:ring-2 focus:ring-brand-500"
                      />
                      <span>
                        <PartnerConsentStatement tenantName={tenantName} />
                      </span>
                    </label>
                    <label
                      htmlFor="bulk-ownership"
                      className="flex items-start gap-3 text-sm text-neutral-700"
                    >
                      <input
                        id="bulk-ownership"
                        type="checkbox"
                        checked={ownershipAcknowledged}
                        onChange={(e) => setOwnershipAcknowledged(e.target.checked)}
                        disabled={uploading !== null}
                        className="mt-1 h-5 w-5 shrink-0 rounded border-neutral-300 text-brand-600 focus:ring-2 focus:ring-brand-500"
                      />
                      <span>{partnerOwnershipAttestation(claimTerms, tenantName)}</span>
                    </label>
                  </div>
                </>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="rounded-md border border-status-error-200 bg-status-error-50 px-3.5 py-2.5 text-sm text-status-error-800"
                >
                  {error}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="primary"
                  onClick={upload}
                  disabled={files.length === 0 || uploading !== null || (!batchId && !attested)}
                >
                  {uploading
                    ? `Uploading ${uploading.done}/${uploading.total}…`
                    : batchId
                      ? `Add ${files.length} to this batch`
                      : `Submit ${files.length} ${files.length === 1 ? "CV" : "CVs"} for ${roleTitle}`}
                </Button>
                <button
                  type="button"
                  className="text-sm text-neutral-500 hover:text-neutral-800"
                  onClick={() => {
                    startNewBatch();
                    setOpen(false);
                  }}
                  disabled={uploading !== null}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : null}

          {batchId && batch.data ? (
            <section className="flex flex-col gap-3" aria-live="polite">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-neutral-900">
                  {processed} of {counts?.total ?? 0} processed
                </span>
                {counts ? (
                  <>
                    <Badge tone="success">{counts.submitted} submitted</Badge>
                    {counts.already_yours > 0 ? (
                      <Badge tone="info">{counts.already_yours} already yours</Badge>
                    ) : null}
                    {counts.duplicate > 0 ? (
                      <Badge tone="warning">{counts.duplicate} duplicate</Badge>
                    ) : null}
                    {counts.refused + counts.unreadable > 0 ? (
                      <Badge tone="error">{counts.refused + counts.unreadable} not submitted</Badge>
                    ) : null}
                  </>
                ) : null}
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-neutral-200">
                <div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
              </div>
              <ul className="flex flex-col divide-y divide-neutral-100 rounded-md border border-neutral-200">
                {batch.data.items.map((i) => {
                  const meta = RESULT_META[i.result];
                  return (
                    <li key={i.id} className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:gap-3">
                      <div className="flex min-w-0 items-center gap-2 sm:w-1/3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                        <span className="truncate text-sm text-neutral-800" title={i.fileName}>
                          {i.fileName}
                        </span>
                      </div>
                      <p className="text-sm text-neutral-600 sm:flex-1">
                        {i.candidateName ? (
                          <span className="font-medium text-neutral-800">{i.candidateName}. </span>
                        ) : null}
                        {i.message}
                      </p>
                    </li>
                  );
                })}
              </ul>
              {done ? (
                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-neutral-800">Done.</span>
                  <a href="/submissions" className="font-medium text-brand-700 underline">
                    Track your submissions
                  </a>
                  <button
                    type="button"
                    className="text-neutral-600 underline"
                    onClick={startNewBatch}
                  >
                    Submit another batch
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : null}

      {list.data.batches.length > 0 ? (
        <section className="flex flex-col gap-1 border-t border-neutral-100 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Your recent batches for this role
          </p>
          <ul className="flex flex-col text-sm">
            {list.data.batches.map((b) => (
              <li key={b.id}>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(true);
                    setFiles([]);
                    setError(null);
                    setBatchId(b.id);
                  }}
                  className={
                    b.id === batchId
                      ? "w-full rounded-button bg-brand-50 px-2 py-1.5 text-left text-brand-800"
                      : "w-full rounded-button px-2 py-1.5 text-left text-neutral-700 hover:bg-neutral-100"
                  }
                >
                  {new Date(b.createdAt).toLocaleString("en-IN", {
                    day: "numeric",
                    month: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}{" "}
                  · {b.counts.total} files · {b.counts.submitted} submitted
                  {b.done ? "" : " · in progress"}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </Card>
  );
}
