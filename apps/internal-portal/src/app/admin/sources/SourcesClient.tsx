"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ApplicationSource,
  IngestionMode,
  ListTenantSourcesOutput,
  TenantSourceRow,
} from "@hireops/api-types";
import { Input, Select, Switch, Button } from "@hireops/ui";
import { Card, TableShell, Thead, Th, Tbody, Tr, Td } from "@/components/ui";
import { PageHeader } from "@/components/patterns";
import { PageContainer } from "@/components/nav/PageContainer";
import { trpc, handleTRPCError } from "@/lib/trpc-client";
import {
  JOB_BOARD_KEYS,
  SOURCE_CONFIG_FIELDS,
  trackedChannel,
  type ConfigField,
} from "@/lib/source-channels";

/**
 * Admin Sources editor (T1.1 / G04) — the sourcing-channel registry.
 *
 * A table of the tenant's configured channels + an add/edit panel. Everything
 * is REAL config: enabling/disabling and relabelling flow through to the
 * recruiter source surfaces (the Candidates filter + column read these labels).
 *
 * HONESTY — the ingestion-mode column never claims a channel auto-pulls. A
 * "Connector (work package)" channel is CONFIGURED, not live; the copy says so.
 * The only channels that actually ingest today do it through the existing
 * portal/manual flows (the public career-site apply form, partner submissions,
 * recruiter-entered attribution).
 *
 * DEMO-SOURCES — the edit panel shows the settings each source actually needs
 * (SOURCE_CONFIG_FIELDS) instead of one free-text detail, plus a line on how
 * candidates arrive through it today. Job boards choose the boards they post
 * on; each gets a tracked apply link on the requisition's Publish panel.
 * Fields marked "rollout" are recorded but nothing acts on them yet.
 */

// The canonical taxonomy (application_source enum) + platform default labels.
// The registry is CONFIG over this fixed list — an admin can relabel/disable,
// never invent a new enum value.
const SOURCE_ORDER: { value: ApplicationSource; defaultLabel: string; detailHint: string }[] = [
  {
    value: "career_site",
    defaultLabel: "Career site",
    detailHint: "Career-site slug (e.g. careers)",
  },
  { value: "referral", defaultLabel: "Referral", detailHint: "Referral programme name" },
  { value: "partner_empanelled", defaultLabel: "Partner", detailHint: "Partner portal reference" },
  {
    value: "partner_adhoc",
    defaultLabel: "Partner (ad-hoc)",
    detailHint: "Intake mailbox address",
  },
  {
    value: "job_board",
    defaultLabel: "Job board",
    detailHint: "Job-board name (LinkedIn, Naukri…)",
  },
  { value: "agency_search", defaultLabel: "Agency search", detailHint: "Agency / desk name" },
  { value: "talent_pool", defaultLabel: "Talent pool", detailHint: "Pool / segment name" },
  { value: "whatsapp", defaultLabel: "WhatsApp", detailHint: "WhatsApp business number" },
  {
    value: "bulk_upload",
    defaultLabel: "Bulk upload",
    detailHint: "Agency / RPO the files came from",
  },
];

const INGESTION_OPTIONS: { value: IngestionMode; label: string }[] = [
  { value: "manual", label: "Manual / portal" },
  { value: "connector_pending", label: "Connector (work package)" },
];

function defaultLabelFor(source: ApplicationSource): string {
  return SOURCE_ORDER.find((s) => s.value === source)?.defaultLabel ?? source;
}
function detailHintFor(source: ApplicationSource): string {
  return SOURCE_ORDER.find((s) => s.value === source)?.detailHint ?? "Channel detail";
}

interface FormState {
  sourceEnum: ApplicationSource;
  label: string;
  enabled: boolean;
  ingestionMode: IngestionMode;
  detail: string;
  config: Record<string, string>;
  notes: string;
}

const EMPTY_FORM: FormState = {
  sourceEnum: "career_site",
  label: "",
  enabled: true,
  ingestionMode: "manual",
  detail: "",
  config: {},
  notes: "",
};

/** One configuration field, rendered by type. */
function ConfigFieldInput({
  field,
  value,
  onChange,
}: {
  field: ConfigField;
  value: string;
  onChange: (next: string) => void;
}) {
  const label = (
    <span className="mb-1 flex items-center gap-2 text-sm font-medium text-neutral-700">
      {field.label}
      {field.rollout ? (
        <span className="rounded-full border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
          Available in rollout
        </span>
      ) : null}
    </span>
  );
  if (field.type === "boards") {
    const chosen = new Set(
      value
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean),
    );
    return (
      <div className="sm:col-span-2">
        {label}
        <div className="flex flex-wrap gap-2">
          {JOB_BOARD_KEYS.map((key) => {
            const on = chosen.has(key);
            return (
              <button
                key={key}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  const next = new Set(chosen);
                  if (on) next.delete(key);
                  else next.add(key);
                  onChange(JOB_BOARD_KEYS.filter((k) => next.has(k)).join(","));
                }}
                className={`rounded-full border px-3 py-1 text-sm transition-colors ${
                  on
                    ? "border-brand-500 bg-brand-50 font-medium text-brand-700"
                    : "border-neutral-300 bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                {trackedChannel(key)?.label ?? key}
              </button>
            );
          })}
        </div>
        {field.hint ? <p className="mt-1 text-xs text-neutral-500">{field.hint}</p> : null}
      </div>
    );
  }
  if (field.type === "toggle") {
    return (
      <div className="flex items-center justify-between gap-4">
        <div>
          {label}
          {field.hint ? <p className="text-xs text-neutral-500">{field.hint}</p> : null}
        </div>
        <Switch
          checked={value === "yes"}
          onCheckedChange={(next) => onChange(next ? "yes" : "no")}
          label={value === "yes" ? "On" : "Off"}
        />
      </div>
    );
  }
  if (field.type === "select") {
    return (
      <div>
        {label}
        <Select
          options={field.options ?? []}
          value={value}
          onValueChange={(v) => onChange(v)}
          placeholder="Choose…"
        />
        {field.hint ? <p className="mt-1 text-xs text-neutral-500">{field.hint}</p> : null}
      </div>
    );
  }
  return (
    <div>
      {label}
      <Input
        type={field.type === "number" ? "number" : "text"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={200}
        placeholder={field.placeholder}
        hint={field.hint}
        aria-label={field.label}
      />
    </div>
  );
}

export function SourcesClient({ initial }: { initial: ListTenantSourcesOutput }) {
  const query = trpc.listTenantSources.useQuery(undefined, { initialData: initial });
  const rows = query.data?.rows ?? [];

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const upsert = trpc.upsertTenantSource.useMutation({
    onSuccess: async (res) => {
      await query.refetch();
      setNotice(`Saved “${res.row.label}”.`);
      resetForm();
    },
    onError: (err) => {
      setNotice(`Save failed: ${err.message}`);
      handleTRPCError(err);
    },
  });

  const toggle = trpc.setTenantSourceEnabled.useMutation({
    onSuccess: async (res) => {
      await query.refetch();
      setNotice(`“${res.row.label}” is now ${res.row.enabled ? "enabled" : "disabled"}.`);
    },
    onError: (err) => {
      setNotice(`Update failed: ${err.message}`);
      handleTRPCError(err);
    },
  });

  // Channels not yet configured — the choices when ADDING a new registry row.
  const availableToAdd = useMemo(() => {
    const configured = new Set(rows.map((r) => r.sourceEnum));
    return SOURCE_ORDER.filter((s) => !configured.has(s.value));
  }, [rows]);

  const isEditing = editingId !== null;
  const trimmedLabel = form.label.trim();
  const labelValid = trimmedLabel.length >= 1 && trimmedLabel.length <= 80;
  const busy = upsert.isPending;

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId(null);
  }

  function startEdit(row: TenantSourceRow) {
    setEditingId(row.id);
    setForm({
      sourceEnum: row.sourceEnum,
      label: row.label,
      enabled: row.enabled,
      ingestionMode: row.ingestionMode,
      detail: typeof row.config.detail === "string" ? row.config.detail : "",
      config: { ...row.config },
      notes: row.notes ?? "",
    });
    setNotice(null);
  }

  function startAdd() {
    const first = availableToAdd[0]?.value ?? "career_site";
    setEditingId(null);
    setForm({ ...EMPTY_FORM, sourceEnum: first, label: defaultLabelFor(first) });
    setNotice(null);
  }

  function onSave() {
    if (!labelValid) return;
    const detail = form.detail.trim();
    const notes = form.notes.trim();
    const config: Record<string, string> = {};
    for (const [k, v] of Object.entries(form.config)) {
      const t = v.trim();
      if (t !== "" && k !== "detail") config[k] = t;
    }
    if (detail !== "") config.detail = detail;
    upsert.mutate({
      sourceEnum: form.sourceEnum,
      label: trimmedLabel,
      enabled: form.enabled,
      ingestionMode: form.ingestionMode,
      config,
      notes: notes === "" ? null : notes,
    });
  }

  const formOpen = isEditing || form.label !== "" || query.data?.rows.length === 0;
  const spec = SOURCE_CONFIG_FIELDS[form.sourceEnum];

  // The edit panel sits below the table; bring it into view when it opens.
  const panelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (editingId) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [editingId]);

  return (
    <PageContainer>
      <PageHeader
        title="Sourcing channels"
        subtitle="Declare which channels feed this tenant's pipeline, what to call them, and whether they're on. Labels flow through to the recruiter source views."
        right={
          availableToAdd.length > 0 ? <Button onClick={startAdd}>Add channel</Button> : undefined
        }
      />

      {notice ? (
        <div
          className={`mt-6 rounded-lg border px-4 py-3 text-sm ${
            notice.includes("failed")
              ? "border-status-error-200 bg-status-error-50 text-status-error-700"
              : "border-status-positive-200 bg-status-positive-50 text-status-positive-700"
          }`}
        >
          {notice}
        </div>
      ) : null}

      {/* Honesty banner — config vs ingestion. */}
      <div className="mt-6 rounded-lg border border-brand-200 bg-brand-50 px-4 py-3 text-sm text-brand-800">
        Candidates arrive today through the apply page, tracked apply links (one per job board,
        WhatsApp and referrals), the XML job feed, the partner portal and bulk CV upload. Every
        application is tagged with the channel it came from. Each requisition&apos;s{" "}
        <span className="font-medium">Publish</span> panel has the links and the feed. Posting
        directly through a job board&apos;s own API is a rollout item and is marked as such.
      </div>

      {/* Registry table */}
      <Card className="mt-6 p-0">
        {rows.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm font-medium text-neutral-800">No channels configured yet</p>
            <p className="mt-1 text-sm text-neutral-500">
              Add a channel to start declaring how candidates reach this tenant&apos;s pipeline.
            </p>
          </div>
        ) : (
          <TableShell className="border-0">
            <Thead>
              <Th>Channel</Th>
              <Th>Taxonomy value</Th>
              <Th>How it works today</Th>
              <Th>Ingestion</Th>
              <Th>Enabled</Th>
              <Th numeric>Actions</Th>
            </Thead>
            <Tbody>
              {rows.map((row) => (
                <Tr key={row.id}>
                  <Td>
                    <div className="font-medium text-neutral-900">{row.label}</div>
                    {row.notes ? (
                      <div className="mt-0.5 text-xs text-neutral-500">{row.notes}</div>
                    ) : null}
                  </Td>
                  <Td label="Taxonomy value">
                    <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-xs text-neutral-600">
                      {row.sourceEnum}
                    </code>
                  </Td>
                  <Td label="How it works today">
                    <p className="max-w-md text-xs text-neutral-600">
                      {SOURCE_CONFIG_FIELDS[row.sourceEnum]?.howItWorks ??
                        "Recruiter-entered attribution."}
                    </p>
                    {row.sourceEnum === "job_board" && row.config.boards ? (
                      <p className="mt-1 text-xs font-medium text-neutral-800">
                        {row.config.boards
                          .split(",")
                          .map((k) => trackedChannel(k.trim())?.label ?? k)
                          .join(" · ")}
                      </p>
                    ) : null}
                  </Td>
                  <Td label="Ingestion">
                    {row.ingestionMode === "connector_pending" ? (
                      <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-700">
                        Connector (work package)
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-xs font-medium text-neutral-600">
                        Manual / portal
                      </span>
                    )}
                  </Td>
                  <Td label="Enabled">
                    <Switch
                      checked={row.enabled}
                      onCheckedChange={(next) => toggle.mutate({ id: row.id, enabled: next })}
                      disabled={toggle.isPending}
                      label={row.enabled ? "On" : "Off"}
                    />
                  </Td>
                  <Td numeric label="Actions">
                    <button
                      type="button"
                      onClick={() => startEdit(row)}
                      className="text-sm font-medium text-brand-600 hover:underline"
                    >
                      Edit
                    </button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </TableShell>
        )}
      </Card>

      {/* Add / edit panel */}
      {formOpen ? (
        <Card className="mt-6 p-6">
          <div ref={panelRef} className="scroll-mt-6" />
          <h2 className="mb-1 text-sm font-semibold text-neutral-900">
            {isEditing
              ? `Edit channel — ${form.label || defaultLabelFor(form.sourceEnum)}`
              : "Add channel"}
          </h2>
          {spec ? (
            <p className="mb-4 text-sm text-neutral-600">
              <span
                className={`mr-2 inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${
                  spec.liveToday
                    ? "border-status-positive-200 bg-status-positive-50 text-status-positive-700"
                    : "border-amber-200 bg-amber-50 text-amber-700"
                }`}
              >
                {spec.liveToday ? "Live today" : "Rollout"}
              </span>
              {spec.howItWorks}
            </p>
          ) : (
            <div className="mb-4" />
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1 block text-sm font-medium text-neutral-700">Channel</span>
              {isEditing ? (
                <div className="flex h-10 items-center rounded-button border border-neutral-200 bg-neutral-50 px-3 text-sm text-neutral-600">
                  <code className="text-xs">{form.sourceEnum}</code>
                  <span className="ml-2 text-neutral-400">(taxonomy value is fixed)</span>
                </div>
              ) : (
                <Select
                  options={availableToAdd.map((s) => ({
                    value: s.value,
                    label: `${s.defaultLabel} (${s.value})`,
                  }))}
                  value={form.sourceEnum}
                  onValueChange={(v) => {
                    const next = v as ApplicationSource;
                    setForm((f) => ({
                      ...f,
                      sourceEnum: next,
                      label: f.label.trim() === "" ? defaultLabelFor(next) : f.label,
                    }));
                  }}
                  placeholder="Pick a channel"
                />
              )}
            </div>

            <Input
              label="Display label"
              value={form.label}
              onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))}
              maxLength={80}
              required
              error={!labelValid && form.label.length > 0 ? "A label is required" : undefined}
              placeholder={defaultLabelFor(form.sourceEnum)}
            />

            <div>
              <span className="mb-1 block text-sm font-medium text-neutral-700">
                Ingestion mode
              </span>
              <Select
                options={INGESTION_OPTIONS}
                value={form.ingestionMode}
                onValueChange={(v) => setForm((f) => ({ ...f, ingestionMode: v as IngestionMode }))}
              />
              <p className="mt-1 text-xs text-neutral-500">
                {form.ingestionMode === "connector_pending"
                  ? "Configured only, the automated pull is a deferred connector work package."
                  : "Candidates enter via the existing portal / manual flows."}
              </p>
            </div>

            {spec ? (
              <>
                <div className="border-t border-neutral-200 pt-4 sm:col-span-2">
                  <p className="text-sm font-semibold text-neutral-900">Channel settings</p>
                </div>
                {spec.fields.map((field) => (
                  <ConfigFieldInput
                    key={field.key}
                    field={field}
                    value={form.config[field.key] ?? ""}
                    onChange={(next) =>
                      setForm((f) => ({ ...f, config: { ...f.config, [field.key]: next } }))
                    }
                  />
                ))}
              </>
            ) : (
              <Input
                label="Channel detail (optional)"
                value={form.detail}
                onChange={(e) => setForm((f) => ({ ...f, detail: e.target.value }))}
                maxLength={200}
                hint="Stored as config."
                placeholder={detailHintFor(form.sourceEnum)}
              />
            )}

            <div className="sm:col-span-2">
              <Input
                label="Notes (optional)"
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                maxLength={500}
                placeholder="Internal note about how this channel is used"
              />
            </div>

            <div className="flex items-center justify-between gap-4 sm:col-span-2">
              <div>
                <p className="text-sm font-medium text-neutral-800">Enabled</p>
                <p className="text-xs text-neutral-500">
                  Disabled channels are hidden from the recruiter source filters.
                </p>
              </div>
              <Switch
                checked={form.enabled}
                onCheckedChange={(next) => setForm((f) => ({ ...f, enabled: next }))}
                label={form.enabled ? "On" : "Off"}
              />
            </div>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <Button onClick={onSave} disabled={!labelValid || busy}>
              {busy ? "Saving…" : isEditing ? "Save changes" : "Add channel"}
            </Button>
            <button
              type="button"
              className="text-sm text-neutral-600 hover:underline"
              onClick={resetForm}
            >
              Cancel
            </button>
          </div>
        </Card>
      ) : null}
    </PageContainer>
  );
}
