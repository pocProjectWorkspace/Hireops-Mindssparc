"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Input, Select } from "@hireops/ui";
import { Badge } from "@/components/ui";
import type { BadgeTone } from "@/components/ui";
import { interviewRoundLabel, type InterviewMode } from "@hireops/api-types";
import { trpc } from "@/lib/trpc-client";
import { InterviewDecisionControls } from "./InterviewDecisionControls";
import { AiInterviewRoundSection } from "./AiInterviewRoundSection";
import { SlotFinder } from "@/components/scheduling/SlotFinder";
import { CannotAttendControl } from "@/components/scheduling/CannotAttendControl";
import { formatSlot } from "@/components/scheduling/slot-format";

/**
 * Interview scheduling inside the CandidateDetailDrawer (INT-02). Mirrors
 * OfferSection: shows the rounds already scheduled for this application, and a
 * "Schedule interview" form that picks a plan round + date/time + panel and
 * calls scheduleInterview (which mints the candidate confirm link + invitation
 * email). Reschedule / cancel act on an existing round.
 *
 * PC-8 / PC-9 / PC-10: the form offers the tenant's duration presets and a
 * "Find common slots" step (book one, or let the candidate choose from
 * several); each round shows whether a panellist can no longer attend and
 * whether new times are waiting on the candidate; "Can't attend" records it on
 * a panellist's behalf and re-offers automatically.
 */

interface Props {
  applicationId: string;
  /** Bumped by the candidate panel's "Schedule interview" (Advance into the
   * interview stage) — opens the form on the next round not yet held. */
  openScheduleSignal?: number;
}

/** Sentinel for the lead picker's "No lead" option (Select values can't be ""). */
const NO_LEAD = "__none__";

const MODE_LABEL: Record<string, string> = {
  video: "Video",
  onsite: "On-site",
  phone: "Phone",
  ai_async: "AI assessment",
};

const MODE_OPTIONS: { value: InterviewMode; label: string }[] = [
  { value: "video", label: "Video" },
  { value: "onsite", label: "On-site" },
  { value: "phone", label: "Phone" },
  { value: "ai_async", label: "AI assessment" },
];

const AI_ASYNC_HINT =
  "The candidate answers AI-generated questions in their own time through a private link. Next you review the questions, then send the link by email.";

/** The plan round's own mode when it is a known one, else Video. Sending the
 *  select's value always (rather than omitting it) is what makes the choice
 *  stick, so the default must reproduce what the API would have picked. */
function initialMode(planMode: string | undefined): InterviewMode {
  return MODE_OPTIONS.some((o) => o.value === planMode) ? (planMode as InterviewMode) : "video";
}

export function InterviewScheduleSection({ applicationId, openScheduleSignal = 0 }: Props) {
  const queryClient = useQueryClient();
  const plan = trpc.getInterviewPlan.useQuery({ applicationId });
  const list = trpc.listInterviewsByApplication.useQuery({ applicationId });
  const members = trpc.listTenantMemberships.useQuery(undefined);
  const [showForm, setShowForm] = useState(false);
  const [rescheduleRound, setRescheduleRound] = useState<number | null>(null);
  const sectionRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (openScheduleSignal > 0) {
      setRescheduleRound(null);
      setShowForm(true);
      sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [openScheduleSignal]);
  const [rescheduleFrom, setRescheduleFrom] = useState<CurrentBooking | null>(null);

  const offers = trpc.listSlotOffersByApplication.useQuery({ applicationId });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: [["listInterviewsByApplication"]] });
    void queryClient.invalidateQueries({ queryKey: [["listUpcomingInterviews"]] });
    void queryClient.invalidateQueries({ queryKey: [["listSlotOffersByApplication"]] });
  };
  const cancelOffer = trpc.cancelSlotOffer.useMutation({ onSuccess: invalidate });
  const openOffers = (offers.data?.items ?? []).filter((o) => o.status === "open");
  const needsReschedule = new Map(
    (offers.data?.needsReschedule ?? []).map((n) => [n.interviewId, n] as const),
  );

  const cancel = trpc.cancelInterview.useMutation({ onSuccess: invalidate });

  const rows = list.data?.rows ?? [];
  const activeRounds = new Set(
    rows.filter((r) => r.status !== "cancelled").map((r) => r.roundNumber),
  );
  const planRounds = plan.data?.rounds ?? [];

  return (
    <section ref={sectionRef} className="rounded-lg border border-neutral-200 bg-white p-4">
      <header className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
          Interviews
        </h3>
        {planRounds.length > 0 && !showForm && rescheduleRound === null ? (
          <Button variant="primary" size="sm" onClick={() => setShowForm(true)}>
            Schedule interview
          </Button>
        ) : null}
      </header>

      {planRounds.length === 0 ? (
        <p className="text-sm text-neutral-500">
          No interview plan on this requisition yet. Define rounds on the requisition first.
        </p>
      ) : null}

      {openOffers.length > 0 ? (
        <ul className="mb-3 space-y-2">
          {openOffers.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand-200 bg-brand-50/40 p-2 text-xs text-brand-800"
            >
              <span>
                <span className="font-medium">
                  Round {o.roundNumber} · {o.roundName}:
                </span>{" "}
                {o.reason === "panelist_unavailable"
                  ? "rescheduling in progress, "
                  : o.reason === "candidate_reschedule"
                    ? "candidate asked to reschedule, "
                    : ""}
                waiting for the candidate to pick one of {o.slots.length} times (link expires{" "}
                {formatSlot(o.expiresAt)}).
              </span>
              <Button
                variant="tertiary"
                size="sm"
                disabled={cancelOffer.isPending}
                onClick={() => cancelOffer.mutate({ offerId: o.id })}
              >
                Withdraw time options
              </Button>
            </li>
          ))}
        </ul>
      ) : null}

      {showForm ? (
        <ScheduleForm
          applicationId={applicationId}
          planRounds={planRounds}
          disabledRounds={activeRounds}
          members={members.data?.items ?? []}
          mode="schedule"
          onDone={() => {
            setShowForm(false);
            invalidate();
          }}
          onCancel={() => setShowForm(false)}
        />
      ) : null}

      {rescheduleRound !== null ? (
        <ScheduleForm
          applicationId={applicationId}
          planRounds={planRounds}
          disabledRounds={new Set()}
          forcedRound={rescheduleRound}
          current={rescheduleFrom ?? undefined}
          members={members.data?.items ?? []}
          mode="reschedule"
          onDone={() => {
            setRescheduleRound(null);
            invalidate();
          }}
          onCancel={() => setRescheduleRound(null)}
        />
      ) : null}

      <ul className="mt-3 space-y-3">
        {rows.map((iv) => (
          <li key={iv.id} className="rounded-md border border-neutral-200 p-3">
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="font-medium text-neutral-900">{interviewRoundLabel(iv)}</span>
              <Badge tone={statusTone(iv.status)}>{iv.status}</Badge>
            </div>
            <p className="text-xs text-neutral-600">
              {iv.mode === "ai_async" && !iv.scheduledStart
                ? "In candidate's own time"
                : formatWhen(iv.scheduledStart)}{" "}
              · {MODE_LABEL[iv.mode] ?? iv.mode} · {iv.durationMinutes}m
            </p>
            <p className="mt-1 text-xs text-neutral-500">
              Panel: {iv.panel.map((p) => p.name ?? "member").join(", ") || "—"}
            </p>
            {needsReschedule.has(iv.id) && iv.status === "scheduled" ? (
              <p className="mt-1 text-xs text-status-warning-700">
                Needs rescheduling: {needsReschedule.get(iv.id)?.reasons.join("; ")}
              </p>
            ) : null}
            <div className="mt-1">
              {iv.candidateConfirmedAt ? (
                <Badge tone="success">Candidate confirmed</Badge>
              ) : iv.status === "scheduled" && iv.mode !== "ai_async" ? (
                <Badge tone="warning">Awaiting confirmation</Badge>
              ) : null}
            </div>
            {/* The AI assessment is driven from here as well as the interviews
                list — the recruiter who scheduled it from the drawer should not
                have to go looking for the generate / approve / issue steps. */}
            {iv.mode === "ai_async" ? (
              <div className="mt-2">
                <AiInterviewRoundSection interviewId={iv.id} />
              </div>
            ) : null}
            {/* AIA-FIX-1 — once the candidate's AI assessment answers are in,
                there is nothing left to cancel; the card above shows
                "Answers received" and the evidence report. */}
            {iv.status === "scheduled" && !(iv.mode === "ai_async" && iv.aiAnswersReceivedAt) ? (
              <div className="mt-2 flex gap-2">
                {/* No slot to move on an AI assessment, and rescheduling would
                    replace the round and orphan its questions and link. A new
                    link is sent from the card above. */}
                {iv.mode !== "ai_async" ? (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowForm(false);
                      // D-51 — open the form on the CURRENT booking (panel,
                      // lead, duration, mode, time), not on blank plan defaults.
                      setRescheduleFrom({
                        panel: iv.panel.map((p) => p.membershipId),
                        lead: iv.panel.find((p) => p.isLead)?.membershipId ?? "",
                        durationMinutes: iv.durationMinutes,
                        mode: iv.mode,
                        start: iv.scheduledStart,
                        meetingUrl: iv.meetingUrl ?? "",
                      });
                      setRescheduleRound(iv.roundNumber);
                    }}
                  >
                    Reschedule
                  </Button>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={cancel.isPending}
                  onClick={() => {
                    const reason = window.prompt("Cancel reason?", "No longer needed") ?? "";
                    if (reason) cancel.mutate({ interviewId: iv.id, reason });
                  }}
                >
                  Cancel
                </Button>
              </div>
            ) : null}
            {iv.status === "scheduled" && iv.mode !== "ai_async" && iv.panel.length > 0 ? (
              <div className="mt-2">
                <CannotAttendControl
                  interviewId={iv.id}
                  panel={iv.panel.map((p) => ({ membershipId: p.membershipId, name: p.name }))}
                  onChanged={invalidate}
                />
              </div>
            ) : null}
            {iv.status === "scheduled" || iv.status === "completed" ? (
              <InterviewDecisionControls interview={iv} onChanged={invalidate} />
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}

interface CurrentBooking {
  panel: string[];
  lead: string;
  durationMinutes: number;
  mode: string;
  start: string | null;
  meetingUrl: string;
}

/** "10:00" → "10:00 AM". */
function formatTime12(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const suffix = h < 12 ? "AM" : "PM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Every 15 minutes, 7:00 AM to 9:45 PM, labelled unambiguously. */
const TIME_OPTIONS = Array.from({ length: (22 - 7) * 4 }, (_, i) => {
  const mins = 7 * 60 + i * 15;
  const v = `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
  return { value: v, label: formatTime12(v) };
});

function outsideHours(
  hhmm: string,
  s: { workingHoursStart?: string; workingHoursEnd?: string },
): boolean {
  if (!s.workingHoursStart || !s.workingHoursEnd) return false;
  return hhmm < s.workingHoursStart || hhmm >= s.workingHoursEnd;
}

/** ISO → the value a datetime-local input expects, in the browser's zone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

interface PlanRound {
  roundNumber: number;
  roundName: string;
  durationMinutes: number;
  mode: string;
  defaultPanelMembershipIds: string[];
}
interface Membership {
  membershipId: string;
  displayName: string | null;
  email: string | null;
}

function ScheduleForm({
  applicationId,
  planRounds,
  disabledRounds,
  forcedRound,
  current,
  members,
  mode,
  onDone,
  onCancel,
}: {
  current?: CurrentBooking;
  applicationId: string;
  planRounds: PlanRound[];
  disabledRounds: Set<number>;
  forcedRound?: number;
  members: Membership[];
  mode: "schedule" | "reschedule";
  onDone: () => void;
  onCancel: () => void;
}) {
  const schedule = trpc.scheduleInterview.useMutation({ onSuccess: onDone });
  const reschedule = trpc.rescheduleInterview.useMutation({ onSuccess: onDone });
  const settings = trpc.getSchedulingSettings.useQuery({});

  const firstSelectable =
    forcedRound ??
    planRounds.find((r) => !disabledRounds.has(r.roundNumber))?.roundNumber ??
    planRounds[0]?.roundNumber ??
    1;
  const [roundNumber, setRoundNumber] = useState<number>(firstSelectable);
  const selectedRound = planRounds.find((r) => r.roundNumber === roundNumber);
  const [start, setStart] = useState(() => toLocalInput(current?.start ?? null));
  const [meetingUrl, setMeetingUrl] = useState(current?.meetingUrl ?? "");
  const [panel, setPanel] = useState<string[]>(
    current?.panel ?? selectedRound?.defaultPanelMembershipIds ?? [],
  );
  const [lead, setLead] = useState<string>(current?.lead ?? "");
  const [interviewMode, setInterviewMode] = useState<InterviewMode>(
    initialMode(current?.mode ?? selectedRound?.mode),
  );
  // PC-8 — duration chips: the tenant's presets plus the plan round's own length.
  const [durationMinutes, setDurationMinutes] = useState<number>(
    current?.durationMinutes ?? selectedRound?.durationMinutes ?? 45,
  );
  const durationChips = useMemo(() => {
    const set = new Set<number>(settings.data?.durationPresets ?? [30, 45, 60]);
    set.add(durationMinutes);
    return [...set].sort((a, b) => a - b);
  }, [settings.data?.durationPresets, durationMinutes]);

  const memberLabel = useMemo(() => {
    const m = new Map<string, string>();
    for (const x of members)
      m.set(x.membershipId, x.displayName ?? x.email ?? x.membershipId.slice(0, 8));
    return m;
  }, [members]);

  const roundOptions = planRounds.map((r) => ({
    value: String(r.roundNumber),
    label: interviewRoundLabel(r, ", "),
    disabled: forcedRound === undefined && disabledRounds.has(r.roundNumber),
  }));

  function onRoundChange(v: string) {
    const n = parseInt(v, 10);
    setRoundNumber(n);
    const pr = planRounds.find((r) => r.roundNumber === n);
    setPanel(pr?.defaultPanelMembershipIds ?? []);
    setInterviewMode(initialMode(pr?.mode));
    setDurationMinutes(pr?.durationMinutes ?? settings.data?.defaultDurationMinutes ?? 45);
  }
  function togglePanel(id: string) {
    setPanel((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    // Removing the lead from the panel clears the lead (it read the stale panel
    // before, so the removed person stayed lead).
    if (id === lead && panel.includes(id)) setLead("");
  }

  // An AI assessment has no slot and no meeting; reviewers are optional.
  const isAi = interviewMode === "ai_async";
  const canSubmit = isAi || (start.length > 0 && panel.length >= 1);
  const busy = schedule.isPending || reschedule.isPending;
  const err = schedule.error?.message ?? reschedule.error?.message ?? null;

  function submit(startOverrideIso?: string) {
    if (!startOverrideIso && !canSubmit) return;
    if (!isAi && panel.length === 0) return;
    const payload = {
      applicationId,
      roundNumber,
      scheduledStart: isAi ? undefined : (startOverrideIso ?? new Date(start).toISOString()),
      durationMinutes,
      mode: interviewMode,
      panelMembershipIds: panel,
      leadMembershipId: lead && panel.includes(lead) ? lead : undefined,
      meetingUrl: isAi ? undefined : meetingUrl.trim() || undefined,
    };
    if (mode === "reschedule") reschedule.mutate(payload);
    else schedule.mutate(payload);
  }

  return (
    <form
      className="space-y-3 rounded-md border border-brand-200 bg-brand-50/40 p-3"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
        {mode === "reschedule" ? "Reschedule round" : "Schedule a round"}
      </p>
      <Select
        label="Round"
        options={roundOptions}
        value={String(roundNumber)}
        disabled={forcedRound !== undefined}
        onValueChange={onRoundChange}
      />
      {!isAi ? (
        <div>
          <p className="mb-1 text-sm font-medium text-neutral-700">Duration</p>
          <div className="flex flex-wrap gap-1.5">
            {durationChips.map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={durationMinutes === m}
                onClick={() => setDurationMinutes(m)}
                className={
                  durationMinutes === m
                    ? "rounded-full border border-brand-600 bg-brand-600 px-3 py-1 text-xs font-medium text-white"
                    : "rounded-full border border-neutral-300 bg-white px-3 py-1 text-xs font-medium text-neutral-700 hover:border-brand-400"
                }
              >
                {m} min
              </button>
            ))}
          </div>
        </div>
      ) : null}
      {/* A date picker + an explicit time list ("10:00 AM") instead of the
          browser's datetime box, whose AM/PM toggle booked 10:00 as 22:00. */}
      {!isAi ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Input
              type="date"
              label="Date"
              value={start.slice(0, 10)}
              onChange={(e) => {
                const d = e.target.value;
                setStart(d ? `${d}T${start.slice(11, 16) || "10:00"}` : "");
              }}
            />
            <Select
              label="Time"
              placeholder="Pick a time"
              options={
                start.length >= 16 && !TIME_OPTIONS.some((o) => o.value === start.slice(11, 16))
                  ? [
                      ...TIME_OPTIONS,
                      { value: start.slice(11, 16), label: formatTime12(start.slice(11, 16)) },
                    ].sort((x, y) => x.value.localeCompare(y.value))
                  : TIME_OPTIONS
              }
              value={start.slice(11, 16)}
              onValueChange={(t) => {
                const d = start.slice(0, 10) || new Date().toISOString().slice(0, 10);
                setStart(`${d}T${t}`);
              }}
            />
          </div>
          {start.length >= 16 &&
          settings.data &&
          outsideHours(start.slice(11, 16), settings.data) ? (
            <p className="-mt-1 text-xs font-medium text-status-warning-800">
              {formatTime12(start.slice(11, 16))} is outside working hours (
              {formatTime12(settings.data.workingHoursStart)}–
              {formatTime12(settings.data.workingHoursEnd)}
              ). Check AM / PM before booking.
            </p>
          ) : (
            <p className="-mt-1 text-xs text-neutral-500">
              Or use “Find common slots” below; picking a slot fills the date and time.
            </p>
          )}
        </>
      ) : null}
      <Select
        label="Mode"
        options={MODE_OPTIONS}
        value={interviewMode}
        onValueChange={(v) => setInterviewMode(initialMode(v))}
        hint={isAi ? AI_ASYNC_HINT : undefined}
      />
      {!isAi ? (
        <label className="block">
          <span className="text-sm font-medium text-neutral-700">Meeting URL (optional)</span>
          <input
            type="url"
            value={meetingUrl}
            onChange={(e) => setMeetingUrl(e.target.value)}
            placeholder="https://meet.example.com/…"
            className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-sm"
          />
        </label>
      ) : null}
      <div>
        <p className="mb-1 text-sm font-medium text-neutral-700">
          {isAi ? "Reviewers" : "Panel"}{" "}
          <span className="text-neutral-400">{isAi ? "(optional)" : "(at least one)"}</span>
        </p>
        {members.length === 0 ? (
          <p className="text-xs text-neutral-500">No memberships available.</p>
        ) : (
          <div className="flex max-h-32 flex-col gap-1 overflow-y-auto rounded-md border border-neutral-200 bg-white p-2">
            {members.map((m) => (
              <label
                key={m.membershipId}
                className="flex items-center gap-2 text-sm text-neutral-700"
              >
                <input
                  type="checkbox"
                  checked={panel.includes(m.membershipId)}
                  onChange={() => togglePanel(m.membershipId)}
                />
                {memberLabel.get(m.membershipId)}
              </label>
            ))}
          </div>
        )}
      </div>
      {panel.length > 0 ? (
        <Select
          label="Lead (optional)"
          // "No lead" is a real option, so a chosen lead can be removed again.
          options={[
            { value: NO_LEAD, label: "No lead" },
            ...panel.map((id) => ({ value: id, label: memberLabel.get(id) ?? id })),
          ]}
          value={lead || NO_LEAD}
          onValueChange={(v) => setLead(v === NO_LEAD ? "" : v)}
        />
      ) : null}
      {!isAi ? (
        <SlotFinder
          applicationId={applicationId}
          roundNumber={roundNumber}
          durationMinutes={durationMinutes}
          panelMembershipIds={panel}
          leadMembershipId={lead || undefined}
          mode={interviewMode}
          meetingUrl={meetingUrl.trim() || undefined}
          allowOffer={mode === "schedule"}
          onBook={(iso) => submit(iso)}
          onPick={(iso) => setStart(toLocalInput(iso))}
          onOffered={onDone}
        />
      ) : null}
      {err ? <p className="text-xs text-status-error-700">{err}</p> : null}
      <div className="flex gap-2">
        {/* type="submit" is REQUIRED. The Button primitive defaults to
            type="button" (deliberately — so a stray button in a form cannot
            submit it), which meant this button rendered as a no-op: the form's
            onSubmit never fired, no request was made, and there was no error to
            show. It read as "clicking Schedule does nothing". */}
        <Button type="submit" variant="primary" size="sm" disabled={!canSubmit || busy}>
          {busy
            ? "Saving…"
            : mode === "reschedule"
              ? "Reschedule"
              : isAi
                ? "Add assessment"
                : "Schedule"}
        </Button>
        <Button variant="secondary" size="sm" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function statusTone(status: string): BadgeTone {
  switch (status) {
    case "scheduled":
      return "info";
    case "completed":
      return "success";
    case "no_show":
    case "cancelled":
      return "warning";
    default:
      return "neutral";
  }
}

// Shown in the viewer's own time zone (IST for an India tenant), not the UTC
// stored value: slicing the ISO string showed a 09:30 IST booking as 04:00 (D-37).
function formatWhen(iso: string | null): string {
  if (!iso) return "Time TBC";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Time TBC";
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
