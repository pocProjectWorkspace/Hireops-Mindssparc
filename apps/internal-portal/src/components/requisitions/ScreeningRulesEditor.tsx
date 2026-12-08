"use client";

import { useState } from "react";
import {
  KNOCKOUT_FIELD_CATALOGUE,
  knockoutFieldDef,
  type RequisitionKnockoutInput,
} from "@hireops/api-types";
import { trpc, handleTRPCError } from "@/lib/trpc-client";
import { Button } from "@/components/ui";

/**
 * D-22 / D-39 — edit a live requisition's knockouts and its diverse-slate
 * requirement. Before this, both could only be set in the creation wizard, so a
 * posted requisition showed "No knockouts defined." with no way to add one.
 * Knockouts apply to applications evaluated from now on.
 */

type KnockoutType = RequisitionKnockoutInput["type"];

const TYPE_LABELS: Record<KnockoutType, string> = {
  boolean: "Must be present",
  numeric_min: "At least (minimum)",
  numeric_max: "At most (maximum)",
  enum: "One of allowed values",
};
const ALL_TYPES: KnockoutType[] = ["boolean", "numeric_min", "numeric_max", "enum"];
const FIELD_OPTIONS = KNOCKOUT_FIELD_CATALOGUE.map((f) => ({
  value: f.fieldPath,
  label: f.source === "parsed_cv" ? f.label : `${f.label} (screening answer)`,
}));

interface Row {
  key: string;
  questionText: string;
  type: KnockoutType;
  fieldPath: string;
  value: string;
}

export interface ExistingKnockout {
  id: string;
  questionText: string;
  type: string;
  thresholdValue?: unknown;
}

const inputCls =
  "w-full rounded-button border border-neutral-300 bg-white px-3 h-9 text-sm text-neutral-900 focus:border-brand-500 focus:outline-none focus:ring-1 focus:ring-brand-500";

function fromExisting(k: ExistingKnockout): Row {
  const t = (
    k.thresholdValue && typeof k.thresholdValue === "object" ? k.thresholdValue : {}
  ) as Record<string, unknown>;
  const type = (ALL_TYPES.includes(k.type as KnockoutType) ? k.type : "boolean") as KnockoutType;
  const value =
    type === "numeric_min" && t.min != null
      ? String(t.min)
      : type === "numeric_max" && t.max != null
        ? String(t.max)
        : type === "enum" && Array.isArray(t.allowed)
          ? (t.allowed as unknown[]).join(", ")
          : "";
  return {
    key: k.id,
    questionText: k.questionText,
    type,
    fieldPath: typeof t.field_path === "string" ? t.field_path : "total_years_experience",
    value,
  };
}

function toInput(r: Row): RequisitionKnockoutInput {
  const base = {
    questionText: r.questionText.trim(),
    type: r.type,
    source: knockoutFieldDef(r.fieldPath)?.source ?? ("parsed_cv" as const),
    fieldPath: r.fieldPath,
  };
  if (r.type === "numeric_min") return { ...base, min: Number(r.value) || 0 };
  if (r.type === "numeric_max") return { ...base, max: Number(r.value) || 0 };
  if (r.type === "enum") {
    return {
      ...base,
      allowed: r.value
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
  }
  return base;
}

export function ScreeningRulesEditor({
  requisitionId,
  knockouts,
  diverseSlateRequired,
  diverseSlateMin,
  compBandMax,
  onSaved,
  onCancel,
}: {
  requisitionId: string;
  knockouts: ExistingKnockout[];
  diverseSlateRequired: boolean;
  diverseSlateMin: number | null;
  compBandMax: string | null;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() => knockouts.map(fromExisting));
  const [slate, setSlate] = useState(diverseSlateRequired);
  const [slateMin, setSlateMin] = useState(diverseSlateMin != null ? String(diverseSlateMin) : "");
  const [error, setError] = useState<string | null>(null);
  const save = trpc.updateRequisitionScreeningRules.useMutation({
    onSuccess: () => onSaved(),
    onError: (err) => {
      setError(err.message);
      handleTRPCError(err);
    },
  });

  const patch = (key: string, p: Partial<Row>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));

  const invalid = rows.find(
    (r) => r.questionText.trim() === "" || (r.type !== "boolean" && r.value.trim() === ""),
  );

  return (
    <div className="space-y-5">
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-medium text-neutral-800">Knockouts</p>
          <Button
            variant="secondary"
            size="sm"
            onClick={() =>
              setRows((rs) => [
                ...rs,
                {
                  key: Math.random().toString(36).slice(2),
                  questionText: "",
                  type: "numeric_min",
                  fieldPath: "total_years_experience",
                  value: "",
                },
              ])
            }
          >
            + Add knockout
          </Button>
        </div>
        <p className="mb-3 text-xs text-neutral-500">
          Hard gates checked against the parsed CV or the candidate&rsquo;s screening answers, for
          applications evaluated from now on. A missing answer shows as &ldquo;unknown&rdquo;, not a
          fail.
        </p>
        {rows.length === 0 ? (
          <p className="text-xs text-neutral-500">
            No knockouts. e.g. &ldquo;Notice ≤ 60 days&rdquo;.
          </p>
        ) : (
          <div className="space-y-3">
            {rows.map((r) => {
              const def = knockoutFieldDef(r.fieldPath);
              return (
                <div key={r.key} className="rounded-lg border border-neutral-200 p-3">
                  <div className="grid grid-cols-2 gap-2">
                    <label className="col-span-2 flex flex-col gap-1 text-xs text-neutral-600">
                      Requirement
                      <input
                        className={inputCls}
                        value={r.questionText}
                        placeholder="e.g. Notice period of 60 days or less"
                        onChange={(e) => patch(r.key, { questionText: e.currentTarget.value })}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-neutral-600">
                      Detail to check
                      <select
                        className={inputCls}
                        value={def ? r.fieldPath : FIELD_OPTIONS[0]?.value}
                        onChange={(e) => {
                          const fieldPath = e.currentTarget.value;
                          const d = knockoutFieldDef(fieldPath);
                          const type =
                            d && !d.types.includes(r.type) ? (d.types[0] ?? r.type) : r.type;
                          const value =
                            d?.valueKind === "money" && r.value.trim() === "" && compBandMax
                              ? String(Math.round(Number(compBandMax)))
                              : r.value;
                          patch(r.key, { fieldPath, type, value });
                        }}
                      >
                        {FIELD_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-xs text-neutral-600">
                      Rule
                      <select
                        className={inputCls}
                        value={r.type}
                        onChange={(e) =>
                          patch(r.key, { type: e.currentTarget.value as KnockoutType })
                        }
                      >
                        {(def?.types ?? ALL_TYPES).map((t) => (
                          <option key={t} value={t}>
                            {TYPE_LABELS[t]}
                          </option>
                        ))}
                      </select>
                    </label>
                    {r.type !== "boolean" ? (
                      <label className="col-span-2 flex flex-col gap-1 text-xs text-neutral-600">
                        {r.type === "enum" ? "Allowed values (comma-separated)" : "Threshold"}
                        {def?.unitHint ? ` (${def.unitHint})` : ""}
                        <input
                          className={inputCls}
                          value={r.value}
                          inputMode={r.type === "enum" ? undefined : "numeric"}
                          placeholder={
                            def?.valueKind === "money" ? "Annual amount, e.g. 900000" : ""
                          }
                          onChange={(e) => patch(r.key, { value: e.currentTarget.value })}
                        />
                      </label>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    className="mt-2 text-xs text-status-error-600 hover:underline"
                    onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                  >
                    Remove
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-neutral-200 pt-4">
        <label className="flex items-center gap-2 text-sm text-neutral-800">
          <input
            type="checkbox"
            checked={slate}
            onChange={(e) => setSlate(e.currentTarget.checked)}
          />
          Diverse slate required
        </label>
        {slate ? (
          <label className="mt-2 flex items-center gap-2 text-xs text-neutral-600">
            Minimum candidates from under-represented groups on the shortlist
            <input
              className="h-8 w-20 rounded-button border border-neutral-300 px-2 text-sm"
              inputMode="numeric"
              value={slateMin}
              placeholder="default"
              onChange={(e) => setSlateMin(e.currentTarget.value.replace(/[^0-9]/g, ""))}
            />
          </label>
        ) : null}
      </div>

      {error ? <p className="text-sm text-status-error-700">{error}</p> : null}
      {invalid ? (
        <p className="text-xs text-status-warning-800">
          Each knockout needs a requirement and a threshold.
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button
          disabled={save.isPending || Boolean(invalid)}
          onClick={() => {
            setError(null);
            const min = slateMin.trim() === "" ? null : Math.min(20, Math.max(1, Number(slateMin)));
            save.mutate({
              requisitionId,
              knockouts: rows.map(toInput),
              diverseSlateRequired: slate,
              diverseSlateMin: slate ? min : null,
            });
          }}
        >
          {save.isPending ? "Saving…" : "Save screening rules"}
        </Button>
        <Button variant="ghost" onClick={onCancel} disabled={save.isPending}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
