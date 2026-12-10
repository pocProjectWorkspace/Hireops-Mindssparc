"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { getSupabaseBrowserClient } from "@/lib/supabase-client";

/**
 * DEMO-CV — the CV a candidate actually sent, rendered in a full-height viewer.
 *
 * The file is fetched through the API (`/api/candidate-resumes/:candidateId`,
 * PII-logged, RLS-scoped) with the recruiter's bearer token and shown from a
 * blob URL — the storage key never reaches the browser and there is no public
 * or signed storage link. PDFs render inline; anything else (DOCX) offers a
 * download, since browsers cannot preview Word files.
 */

const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ??
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/trpc$/, "") ??
  "http://localhost:3001";

async function authHeaders(): Promise<Record<string, string>> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}

type LoadState =
  | { kind: "loading" }
  | { kind: "ready"; url: string; isPdf: boolean; fileName: string; html: string | null }
  | { kind: "missing" }
  | { kind: "error" };

function fileNameFrom(disposition: string | null, fallback: string): string {
  const m = disposition?.match(/filename="([^"]+)"/);
  return m?.[1] ?? fallback;
}

export function ResumeViewer({
  candidateId,
  candidateName,
  onClose,
}: {
  candidateId: string;
  candidateName: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<LoadState>({ kind: "loading" });

  useEffect(() => {
    let url: string | null = null;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`${API_BASE}/api/candidate-resumes/${candidateId}`, {
          headers: await authHeaders(),
        });
        if (res.status === 404) {
          if (!cancelled) setState({ kind: "missing" });
          return;
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        // The API's filename header isn't readable cross-origin, so every
        // download was "cv.docx" — name it after the candidate instead.
        const ext = blob.type.includes("wordprocessingml")
          ? "docx"
          : blob.type === "application/pdf"
            ? "pdf"
            : blob.type === "application/msword"
              ? "doc"
              : "";
        const safeName = candidateName.replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "Candidate";
        const fileName = fileNameFrom(
          res.headers.get("content-disposition"),
          `${safeName} - CV${ext ? `.${ext}` : ""}`,
        );
        const isPdf = blob.type === "application/pdf";
        // Word CVs: ask the API for an HTML rendering to show in the viewer.
        let html: string | null = null;
        if (!isPdf && (blob.type.includes("wordprocessingml") || /\.docx$/i.test(fileName))) {
          try {
            const h = await fetch(`${API_BASE}/api/candidate-resumes/${candidateId}?view=html`, {
              headers: await authHeaders(),
            });
            if (h.ok) html = ((await h.json()) as { html?: string }).html ?? null;
          } catch {
            html = null;
          }
        }
        if (!cancelled) setState({ kind: "ready", url, isPdf, fileName, html });
      } catch {
        if (!cancelled) setState({ kind: "error" });
      }
    })();
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [candidateId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`CV — ${candidateName}`}
      className="fixed inset-0 z-modal flex items-stretch justify-center p-4 sm:p-8"
    >
      <button
        type="button"
        aria-label="Close CV"
        onClick={onClose}
        className="absolute inset-0 bg-neutral-900/50"
      />
      <div className="relative flex w-full max-w-4xl flex-col overflow-hidden rounded-lg bg-white shadow-3">
        <header className="flex items-center justify-between gap-3 border-b border-neutral-200 px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-neutral-900">{candidateName}</p>
            <p className="truncate text-xs text-neutral-500">
              {state.kind === "ready" ? state.fileName : "CV as received"}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {state.kind === "ready" ? (
              <a
                href={state.url}
                download={state.fileName}
                className="rounded-md border border-neutral-300 px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Download
              </a>
            ) : null}
            <Button variant="ghost" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </header>
        <div className="flex-1 bg-neutral-100">
          {state.kind === "loading" ? (
            <p className="p-6 text-sm text-neutral-500">Loading CV…</p>
          ) : state.kind === "missing" ? (
            <p className="p-6 text-sm text-neutral-600">
              No CV file is on record for this candidate. Profiles imported without a file show
              their parsed details only.
            </p>
          ) : state.kind === "error" ? (
            <p className="p-6 text-sm text-status-error-700">
              Couldn&apos;t load the CV. Try again.
            </p>
          ) : state.isPdf ? (
            <iframe
              title={`CV — ${candidateName}`}
              src={state.url}
              className="h-full min-h-[70vh] w-full border-0"
            />
          ) : state.html ? (
            // Sandboxed (no scripts, no same-origin): the document's markup only.
            <iframe
              title={`CV — ${candidateName}`}
              sandbox=""
              srcDoc={`<!doctype html><meta charset="utf-8"><style>body{font:14px/1.55 -apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#1f2933;max-width:780px;margin:28px auto;padding:0 28px}h1,h2,h3{line-height:1.25}table{border-collapse:collapse}td,th{border:1px solid #d9dee3;padding:4px 8px;vertical-align:top}img{max-width:100%}</style>${state.html}`}
              className="h-full min-h-[70vh] w-full border-0 bg-white"
            />
          ) : (
            <p className="p-6 text-sm text-neutral-600">
              This CV couldn&apos;t be shown here (older .doc files can&apos;t be previewed). Use
              Download to open it.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

/** A small "View CV" button that opens the viewer — for rows and headers. */
export function ViewCvButton({
  candidateId,
  candidateName,
  size = "sm",
  variant = "secondary",
  label = "View CV",
}: {
  candidateId: string;
  candidateName: string;
  size?: "sm" | "md";
  variant?: "primary" | "secondary" | "ghost";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size={size} variant={variant} onClick={() => setOpen(true)}>
        {label}
      </Button>
      {open ? (
        <ResumeViewer
          candidateId={candidateId}
          candidateName={candidateName}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
