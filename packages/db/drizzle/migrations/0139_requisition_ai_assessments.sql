-- =====================================================================
-- 0139_requisition_ai_assessments.sql — AI assessment, phase 2 (hand-written)
--
-- One row per requisition: the question set every candidate on the role
-- answers (drafted by AI, edited and approved once by a person), the mix of
-- technical / communication / aptitude questions, and the CV-screening
-- cut-off that decides who the round is offered to.
--
-- ai_interview_sessions keeps its own frozen copy of the questions, so
-- editing this row never changes a round that was already sent.
--
-- The cut-off selects who is SENT the round. Nothing here rejects anyone and
-- there is no score on the answers (the 0119 stance).
--
-- Additive: no existing table changes.
-- =====================================================================
CREATE TABLE "requisition_ai_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"requisition_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	-- { technical, communication, aptitude } — how many of each.
	"mix" jsonb NOT NULL,
	-- Ordered [{ key, prompt, rubricKey, category }].
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	-- NULL = that cut-off is not used.
	"cutoff_ai_score" integer,
	"cutoff_must_have_pct" integer,
	"approved_by_membership_id" uuid,
	"approved_at" timestamp with time zone,
	"model" text,
	"prompt_version" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uniq_requisition_ai_assessments_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "uniq_requisition_ai_assessments_per_requisition" UNIQUE("tenant_id","requisition_id"),
	CONSTRAINT "requisition_ai_assessments_status_check" CHECK ("status" IN ('draft', 'approved')),
	CONSTRAINT "requisition_ai_assessments_questions_array_check" CHECK (jsonb_typeof("questions") = 'array'),
	CONSTRAINT "requisition_ai_assessments_cutoff_check" CHECK (
		("cutoff_ai_score" IS NULL OR "cutoff_ai_score" BETWEEN 1 AND 100)
		AND ("cutoff_must_have_pct" IS NULL OR "cutoff_must_have_pct" BETWEEN 1 AND 100)
	),
	-- A named person approved a non-empty set (the 0119 approval gate).
	CONSTRAINT "requisition_ai_assessments_approval_check" CHECK (
		"status" = 'draft'
		OR ("approved_by_membership_id" IS NOT NULL AND "approved_at" IS NOT NULL AND "questions" <> '[]'::jsonb)
	)
);--> statement-breakpoint
ALTER TABLE "requisition_ai_assessments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "requisition_ai_assessments" ADD CONSTRAINT "requisition_ai_assessments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requisition_ai_assessments" ADD CONSTRAINT "fk_requisition_ai_assessments_requisition" FOREIGN KEY ("tenant_id","requisition_id") REFERENCES "public"."requisitions"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requisition_ai_assessments" ADD CONSTRAINT "fk_requisition_ai_assessments_approved_by" FOREIGN KEY ("tenant_id","approved_by_membership_id") REFERENCES "public"."tenant_user_memberships"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE POLICY "tenant_isolation" ON "requisition_ai_assessments" AS PERMISSIVE FOR ALL TO "authenticated" USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());--> statement-breakpoint

ALTER TABLE public.requisition_ai_assessments FORCE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TRIGGER audit_requisition_ai_assessments
AFTER INSERT OR UPDATE OR DELETE ON public.requisition_ai_assessments
FOR EACH ROW EXECUTE FUNCTION public.audit_record_change();
