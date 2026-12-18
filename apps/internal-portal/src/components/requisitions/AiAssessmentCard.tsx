"use client";

import { useEffect, useState } from "react";
import {
  AI_ASSESSMENT_CATEGORIES,
  AI_ASSESSMENT_SEND_MAX,
  AI_ASSESSMENT_TIME_LIMIT_OPTIONS,
  aiAssessmentMixTotal,
  type AiAssessmentCategory,
  type AiAssessmentCutoff,
  type AiAssessmentMix,
  type AiAssessmentQuestion,
  type RequisitionAiAssessmentView,
  type SendAiAssessmentsOutput,
} from "@hireops/api-types";
import { Badge, Button, Card } from "@/components/ui";
import { useCapabilityFilter } from "@/components/CapabilitiesProvider";
import { useScreeningScoreVisible } from "@/components/ScreeningScoreProvider";
import { useApplicationStageLabel } from "@/components/TenantLabelsProvider";
import { trpc } from "@/lib/trpc-client";
import { assessmentSkipLabel } from "@/lib/ai-assessment";

/**
 * The AI assessment for one role: prepare the questions (AI drafts, a person
 * edits and approves them once), then set a CV-screening cut-off and email the
 * assessment to everyone who meets it. Nobody below the cut-off is rejected.
 */

const CATEGORY_LABEL: Record<AiAssessmentCategory, string> = {
  technical: "Technical",
  communication: "Communication",
  aptitude: "Aptitude",
};

const fieldCls =
  "rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none disabled:bg-neutral-50";

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;

export function AiAssessmentCard({ requisitionId }: { requisitionId: string }) {
  const canSee = useCapabilityFilter();
  const q = trpc.getRequisitionAiAssessment.useQuery({ requisitionId }, { retry: false });

  // The module is off for this tenant, or the role can't manage interviews.
  if (q.error?.data?.code === "FORBIDDEN") return null;

  const setup = q.data;
  return (
    <Card>
      <div className="mb-1 flex items-center gap-2">
        <h3 className="text-sm font-semibold text-neutral-900">AI assessment</h3>
        {setup?.round && setup.status !== "none" ? (
          <Badge tone={setup.status === "approved" ? "success" : "warning"}>
            {setup.status === "approved" ? "Questions approved" : "Questions need approval"}
          </Badge>
        ) : null}
      </div>
      {q.isLoading ? (
        <p className="text-sm text-neutral-500">Loading…</p>
      ) : q.error ? (
        <p className="text-sm text-status-error-700" role="alert">
          {q.error.message}
        </p>
      ) : setup && !setup.round ? (
        <p className="text-sm text-neutral-600">
          This role has no AI assessment round yet. Under Interview rounds below, add a round, set
          its mode to AI assessment and save.
        </p>
      ) : setup ? (
        <>
          <p className="mb-4 text-sm text-neutral-600">
            Candidates answer these questions in their own time from an emailed link. You get an
            evidence report for each person, not a score.
          </p>
          <Questions setup={setup} />
          {setup.status !== "none" ? <TimeLimit setup={setup} /> : null}
          {setup.status === "approved" && canSee(["candidates.triage"]) ? (
            <SendByCutoff setup={setup} />
          ) : null}
        </>
      ) : null}
    </Card>
  );
}

type Draft = Omit<AiAssessmentQuestion, "key">;

function Questions({ setup }: { setup: RequisitionAiAssessmentView }) {
  const utils = trpc.useUtils();
  const { requisitionId, rubric } = setup;
  const [mix, setMix] = useState<AiAssessmentMix>(setup.mix);
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [confirmRedraft, setConfirmRedraft] = useState(false);

  const onSuccess = (next: RequisitionAiAssessmentView) => {
    utils.getRequisitionAiAssessment.setData({ requisitionId }, next);
    setMix(next.mix);
    setDraft(null);
    setConfirmRedraft(false);
  };
  const generate = trpc.generateRequisitionAiQuestions.useMutation({ onSuccess });
  const save = trpc.saveRequisitionAiQuestions.useMutation({ onSuccess });
  const approve = trpc.approveRequisitionAiQuestions.useMutation({ onSuccess });
  const busy = generate.isPending || save.isPending || approve.isPending;
  const error = generate.error ?? save.error ?? approve.error;
  const clearErrors = () => {
    generate.reset();
    save.reset();
    approve.reset();
  };

  const total = aiAssessmentMixTotal(mix);
  const mixOk = total >= setup.questionCountMin && total <= setup.questionCountMax;
  const hasQuestions = setup.questions.length > 0;
  const labels = new Map(rubric.map((c) => [c.key, c.label]));
  const blank = (): Draft => ({
    prompt: "",
    rubricKey: rubric[0]?.key ?? "",
    category: "technical",
  });
  const patch = (i: number, p: Partial<Draft>) =>
    setDraft((d) => d && d.map((row, j) => (j === i ? { ...row, ...p } : row)));

  function runGenerate() {
    clearErrors();
    generate.mutate({ requisitionId, mix });
  }

  return (
    <div>
      {draft ? null : (
        <div className="flex flex-wrap items-end gap-3">
          {AI_ASSESSMENT_CATEGORIES.map((c) => (
            <label key={c} className="text-xs text-neutral-600">
              <span className="mb-1 block">{CATEGORY_LABEL[c]} questions</span>
              <input
                type="number"
                min={0}
                max={setup.questionCountMax}
                value={mix[c]}
                disabled={busy || !setup.questionsEnabled}
                onChange={(e) =>
                  setMix({
                    ...mix,
                    [c]: Math.min(
                      setup.questionCountMax,
                      Math.max(0, Math.trunc(Number(e.target.value)) || 0),
                    ),
                  })
                }
                className={`${fieldCls} w-24`}
              />
            </label>
          ))}
          <Button
            size="sm"
            variant={hasQuestions ? "secondary" : "primary"}
            disabled={busy || !mixOk || !setup.questionsEnabled}
            onClick={() => (hasQuestions ? setConfirmRedraft(true) : runGenerate())}
          >
            {generate.isPending
              ? "Drafting…"
              : hasQuestions
                ? "Draft again"
                : "Draft questions with AI"}
          </Button>
          {hasQuestions ? null : (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft([blank()])}>
              Write them myself
            </Button>
          )}
        </div>
      )}
      {!setup.questionsEnabled && !draft ? (
        <p className="mt-2 text-xs text-neutral-500">
          AI drafting is switched off. An admin can turn it on in AI settings, or you can write the
          questions yourself.
        </p>
      ) : !mixOk && !draft ? (
        <p className="mt-2 text-xs text-status-error-700">
          That&apos;s {plural(total, "question")}. Choose between {setup.questionCountMin} and{" "}
          {setup.questionCountMax} in total.
        </p>
      ) : null}
      {confirmRedraft && !busy ? (
        <div
          role="alertdialog"
          aria-label="Confirm new draft"
          className="mt-3 flex flex-wrap items-center gap-2 rounded-md border border-neutral-300 px-3 py-2 text-sm"
        >
          <span>
            This replaces the current questions, and the new ones need approval. Assessments already
            sent don&apos;t change.
          </span>
          <Button size="sm" onClick={runGenerate}>
            Replace questions
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirmRedraft(false)}>
            Cancel
          </Button>
        </div>
      ) : null}

      {draft ? (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500">
            Ask about the work. Avoid anything that could reveal age, family, health, religion or
            origin.
          </p>
          {draft.map((row, i) => (
            <div key={i} className="rounded-md border border-neutral-200 p-3">
              <textarea
                aria-label={`Question ${i + 1}`}
                rows={3}
                maxLength={600}
                value={row.prompt}
                disabled={busy}
                onChange={(e) => patch(i, { prompt: e.target.value })}
                className={`${fieldCls} w-full`}
              />
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Question ${i + 1} category`}
                  value={row.category}
                  disabled={busy}
                  onChange={(e) => patch(i, { category: e.target.value as AiAssessmentCategory })}
                  className={fieldCls}
                >
                  {AI_ASSESSMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={`Question ${i + 1} scorecard criterion`}
                  value={labels.has(row.rubricKey) ? row.rubricKey : ""}
                  disabled={busy}
                  onChange={(e) => patch(i, { rubricKey: e.target.value })}
                  className={fieldCls}
                >
                  {labels.has(row.rubricKey) ? null : (
                    <option value="" disabled>
                      Choose a criterion
                    </option>
                  )}
                  {rubric.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setDraft(draft.filter((_, j) => j !== i))}
                  className="ml-auto text-xs text-status-error-600 hover:underline"
                >
                  Remove
                </button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={
                busy ||
                draft.length === 0 ||
                draft.some((d) => !d.prompt.trim() || !labels.has(d.rubricKey))
              }
              onClick={() => {
                clearErrors();
                save.mutate({
                  requisitionId,
                  updatedAt: setup.updatedAt,
                  questions: draft.map((d) => ({ ...d, prompt: d.prompt.trim() })),
                });
              }}
            >
              {save.isPending ? "Saving…" : "Save questions"}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy || draft.length >= setup.questionCountMax}
              onClick={() => setDraft([...draft, blank()])}
            >
              Add question
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => setDraft(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : hasQuestions ? (
        <div className="mt-4">
          <ol className="space-y-2">
            {setup.questions.map((item, i) => (
              <li key={item.key} className="flex gap-2 text-sm">
                <span className="w-5 shrink-0 tabular-nums text-neutral-500">{i + 1}.</span>
                <div>
                  <p className="text-neutral-900">{item.prompt}</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {CATEGORY_LABEL[item.category]} ·{" "}
                    {labels.get(item.rubricKey) ?? (
                      <span className="text-status-error-700">criterion no longer exists</span>
                    )}
                  </p>
                </div>
              </li>
            ))}
          </ol>
          {setup.staleQuestionKeys.length > 0 ? (
            <p className="mt-3 text-sm text-status-error-700" role="alert">
              The round&apos;s scorecard has changed. Edit the questions marked above and approve
              them again before sending.
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {setup.status === "draft" ? (
              <Button
                size="sm"
                disabled={
                  busy ||
                  setup.staleQuestionKeys.length > 0 ||
                  setup.questions.length < setup.questionCountMin ||
                  setup.questions.length > setup.questionCountMax ||
                  !setup.updatedAt
                }
                onClick={() => {
                  clearErrors();
                  if (setup.updatedAt) {
                    approve.mutate({ requisitionId, updatedAt: setup.updatedAt });
                  }
                }}
              >
                {approve.isPending ? "Approving…" : "Approve questions"}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                setDraft(
                  setup.questions.map(({ prompt, rubricKey, category }) => ({
                    prompt,
                    rubricKey,
                    category,
                  })),
                )
              }
            >
              Edit questions
            </Button>
            <span className="text-xs text-neutral-500">
              {setup.status === "approved"
                ? `Approved by ${setup.approvedByName ?? "a team member"}. Editing needs a new approval; assessments already sent don't change.`
                : setup.questions.length < setup.questionCountMin ||
                    setup.questions.length > setup.questionCountMax
                  ? `An assessment needs ${setup.questionCountMin} to ${setup.questionCountMax} questions.`
                  : "Approve once, and every candidate on this role gets these questions."}
            </span>
          </div>
        </div>
      ) : null}
      {error ? (
        <p className="mt-2 text-sm text-status-error-700" role="alert">
          {error.message}
        </p>
      ) : null}
    </div>
  );
}

/**
 * AIA-TIMER-1 — how long a candidate has once they start. Saved on change;
 * it is not part of the approval, so no re-approval is needed, and each
 * assessment keeps the limit it was sent with.
 */
function TimeLimit({ setup }: { setup: RequisitionAiAssessmentView }) {
  const utils = trpc.useUtils();
  const { requisitionId, timeLimitMinutes } = setup;
  const save = trpc.setRequisitionAiTimeLimit.useMutation({
    onSuccess: (next) => utils.getRequisitionAiAssessment.setData({ requisitionId }, next),
  });
  const options: number[] = AI_ASSESSMENT_TIME_LIMIT_OPTIONS.some((m) => m === timeLimitMinutes)
    ? [...AI_ASSESSMENT_TIME_LIMIT_OPTIONS]
    : [...AI_ASSESSMENT_TIME_LIMIT_OPTIONS, timeLimitMinutes].sort((a, b) => a - b);
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <span className="text-neutral-900">
        Time limit: <span className="font-medium">{timeLimitMinutes} minutes</span>
      </span>
      <label className="text-xs text-neutral-600">
        <span className="sr-only">Change the time limit</span>
        <select
          value={timeLimitMinutes}
          disabled={save.isPending}
          onChange={(e) => save.mutate({ requisitionId, timeLimitMinutes: Number(e.target.value) })}
          className={fieldCls}
        >
          {options.map((m) => (
            <option key={m} value={m}>
              {m} minutes
            </option>
          ))}
        </select>
      </label>
      <span className="text-xs text-neutral-500">
        {save.isPending
          ? "Saving…"
          : "Counts from when the candidate starts. Applies to assessments sent from now on."}
      </span>
      {save.error ? (
        <p className="w-full text-sm text-status-error-700" role="alert">
          {save.error.message}
        </p>
      ) : null}
    </div>
  );
}

/** "" = not used; otherwise a whole number from 1 to 100. */
function parseCutoff(raw: string): number | null | undefined {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 && n <= 100 ? n : undefined;
}

function SendByCutoff({ setup }: { setup: RequisitionAiAssessmentView }) {
  const utils = trpc.useUtils();
  const { requisitionId } = setup;
  const scoreVisible = useScreeningScoreVisible();
  const stageLabel = useApplicationStageLabel();
  const [score, setScore] = useState(String(setup.cutoff.aiScore ?? ""));
  const [mustHave, setMustHave] = useState(String(setup.cutoff.mustHavePct ?? ""));
  const [days, setDays] = useState(String(setup.defaultExpiryDays));
  const [skip, setSkip] = useState<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<{
    output: SendAiAssessmentsOutput;
    names: Map<string, string>;
  } | null>(null);

  const aiScore = scoreVisible ? parseCutoff(score) : null;
  const mustHavePct = parseCutoff(mustHave);
  const typed: AiAssessmentCutoff | null =
    aiScore === undefined || mustHavePct === undefined ? null : { aiScore, mustHavePct };
  // Wait for typing to stop, so "70" doesn't also look up "7".
  const typedKey = typed ? JSON.stringify(typed) : "";
  const [cutoffKey, setCutoffKey] = useState(typedKey);
  useEffect(() => {
    const t = window.setTimeout(() => setCutoffKey(typedKey), 400);
    return () => window.clearTimeout(t);
  }, [typedKey]);
  const cutoff = cutoffKey ? (JSON.parse(cutoffKey) as AiAssessmentCutoff) : null;
  const hasCutoff = cutoff !== null && (cutoff.aiScore !== null || cutoff.mustHavePct !== null);

  const preview = trpc.previewAiAssessmentCandidates.useQuery(
    { requisitionId, cutoff: cutoff ?? { aiScore: null, mustHavePct: null } },
    { enabled: hasCutoff, retry: false },
  );
  const send = trpc.sendAiAssessments.useMutation({
    onSuccess: (output) => {
      setResult({
        output,
        names: new Map(preview.data?.candidates.map((c) => [c.applicationId, c.name]) ?? []),
      });
      setConfirming(false);
      setSkip(new Set());
      void utils.previewAiAssessmentCandidates.invalidate({ requisitionId });
      void utils.listCandidatesByRequisition.invalidate();
    },
  });

  const settled = typedKey === cutoffKey && !preview.isFetching;
  const data = hasCutoff ? preview.data : undefined;
  const chosen = data?.candidates.filter((c) => !skip.has(c.applicationId)) ?? [];
  const expiresInDays = Number(days);
  const daysOk = Number.isInteger(expiresInDays) && expiresInDays >= 1 && expiresInDays <= 30;

  return (
    <div className="mt-5 border-t border-neutral-200 pt-4">
      <h4 className="text-sm font-semibold text-neutral-900">Send to candidates</h4>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        {scoreVisible ? (
          <label className="text-xs text-neutral-600">
            <span className="mb-1 block">AI score at least</span>
            <input
              type="number"
              min={1}
              max={100}
              value={score}
              placeholder="Not used"
              disabled={send.isPending}
              onChange={(e) => {
                setScore(e.target.value);
                setConfirming(false);
              }}
              className={`${fieldCls} w-28`}
            />
          </label>
        ) : null}
        <label className="text-xs text-neutral-600">
          <span className="mb-1 block">Must-haves met, at least %</span>
          <input
            type="number"
            min={1}
            max={100}
            value={mustHave}
            placeholder="Not used"
            disabled={send.isPending}
            onChange={(e) => {
              setMustHave(e.target.value);
              setConfirming(false);
            }}
            className={`${fieldCls} w-28`}
          />
        </label>
        <label className="text-xs text-neutral-600">
          <span className="mb-1 block">Link valid for (days)</span>
          <input
            type="number"
            min={1}
            max={30}
            value={days}
            disabled={send.isPending}
            onChange={(e) => setDays(e.target.value)}
            className={`${fieldCls} w-28`}
          />
        </label>
      </div>
      <p className="mt-2 text-xs text-neutral-500">
        {typed === null
          ? "Enter whole numbers from 1 to 100, or leave a box empty to ignore it."
          : scoreVisible
            ? "If you fill in both, a candidate has to meet both. Nobody below the cut-off is rejected."
            : "Nobody below the cut-off is rejected."}
      </p>

      {typed !== null && !hasCutoff && typedKey === cutoffKey ? (
        <p className="mt-3 text-sm text-neutral-600">Enter a cut-off to see who meets it.</p>
      ) : preview.error ? (
        <p className="mt-3 text-sm text-status-error-700" role="alert">
          {preview.error.message}
        </p>
      ) : data ? (
        <div className={settled ? "mt-3" : "mt-3 opacity-60"} aria-busy={!settled}>
          <p className="text-sm text-neutral-900" role="status">
            <span className="font-semibold">
              {plural(data.matching, "candidate meets", "candidates meet")} the cut-off.
            </span>{" "}
            <span className="text-neutral-600">
              {[
                `${data.belowCutoff} below it`,
                data.notScreened > 0 ? `${data.notScreened} not screened yet` : null,
                `${data.alreadySent} already in this round`,
              ]
                .filter(Boolean)
                .join(", ")}
              .
            </span>
          </p>
          {data.matching > data.candidates.length ? (
            <p className="mt-1 text-xs text-neutral-500">
              Showing the top {AI_ASSESSMENT_SEND_MAX}. Send these first, and the rest appear here.
            </p>
          ) : null}
          {data.candidates.length > 0 ? (
            <ul className="mt-2 max-h-72 divide-y divide-neutral-100 overflow-y-auto rounded-md border border-neutral-200">
              {data.candidates.map((c) => (
                <li key={c.applicationId}>
                  <label className="flex items-center gap-3 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={!skip.has(c.applicationId)}
                      disabled={send.isPending}
                      onChange={(e) => {
                        const next = new Set(skip);
                        if (e.target.checked) next.delete(c.applicationId);
                        else next.add(c.applicationId);
                        setSkip(next);
                        setConfirming(false);
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate text-neutral-900">{c.name}</span>
                    <span className="shrink-0 text-xs tabular-nums text-neutral-500">
                      {[
                        stageLabel(c.stage),
                        c.mustHavesTotal
                          ? `must-haves ${c.mustHavesMet ?? 0}/${c.mustHavesTotal}`
                          : null,
                        c.aiScore != null ? `score ${Math.round(c.aiScore)}` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          ) : null}
          {data.candidates.length > 0 ? (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {confirming ? (
                <>
                  <span className="text-sm text-neutral-900">
                    Email the assessment to {plural(chosen.length, "candidate")} now?
                  </span>
                  <Button
                    size="sm"
                    disabled={send.isPending || !settled || chosen.length === 0 || !daysOk}
                    onClick={() => {
                      if (!cutoff) return;
                      send.mutate({
                        selection: {
                          mode: "ids",
                          applicationIds: chosen.map((c) => c.applicationId),
                        },
                        expiresInDays,
                        cutoff: { requisitionId, ...cutoff },
                      });
                    }}
                  >
                    {send.isPending ? "Sending…" : "Send emails"}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={send.isPending}
                    onClick={() => setConfirming(false)}
                  >
                    Cancel
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  disabled={
                    !settled || chosen.length === 0 || !daysOk || setup.staleQuestionKeys.length > 0
                  }
                  onClick={() => {
                    setResult(null);
                    send.reset();
                    setConfirming(true);
                  }}
                >
                  Send to {plural(chosen.length, "candidate")}
                </Button>
              )}
              {daysOk ? null : (
                <span className="text-xs text-status-error-700">
                  The link can be valid for 1 to 30 days.
                </span>
              )}
            </div>
          ) : null}
        </div>
      ) : preview.isFetching ? (
        <p className="mt-3 text-sm text-neutral-500">Checking candidates…</p>
      ) : null}

      {send.error ? (
        <p className="mt-2 text-sm text-status-error-700" role="alert">
          {send.error.message}
        </p>
      ) : null}
      {result ? <AssessmentSendResult result={result.output} names={result.names} /> : null}
    </div>
  );
}

/** "Sent to 11 of 12", then who was skipped and why. */
export function AssessmentSendResult({
  result,
  names,
  onDismiss,
}: {
  result: SendAiAssessmentsOutput;
  names: ReadonlyMap<string, string>;
  onDismiss?: () => void;
}) {
  const skipped = result.results.filter((r) => r.status === "skipped");
  return (
    <div
      role="status"
      className={`mt-3 rounded-md border px-3 py-2 text-sm ${
        skipped.length > 0
          ? "border-status-warning-200 bg-status-warning-50"
          : "border-status-positive-200 bg-status-positive-50"
      }`}
    >
      <div className="flex items-center gap-3">
        <p className="font-medium text-neutral-900">
          AI assessment sent to {result.sent} of {plural(result.requested, "candidate")}
        </p>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            className="ml-auto text-xs text-neutral-600 hover:text-neutral-900"
          >
            Dismiss
          </button>
        ) : null}
      </div>
      {skipped.length > 0 ? (
        <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-neutral-700">
          {skipped.map((r) => (
            <li key={r.applicationId}>
              <span className="font-medium">
                {names.get(r.applicationId) ?? `Application ${r.applicationId.slice(0, 8)}`}
              </span>
              : {assessmentSkipLabel(r.skipReason)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
