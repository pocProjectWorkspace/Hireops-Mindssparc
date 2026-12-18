-- =====================================================================
-- 0140_requisition_sourcing_briefs.sql — sourcing brief, SRC-A1 (hand-written)
--
-- One row per requisition: the search spec a recruiter runs on Naukri Resdex
-- or LinkedIn Recruiter under THEIR OWN seat (titles, must-have skills and
-- their synonyms, experience, locations, companies to target or skip). AI
-- drafts it from the JD; a person can edit it. The search strings for each
-- board are derived from the spec in code and are not stored.
--
-- HireOps never stores or uses a job-board login, and a brief contacts
-- nobody, so there is no status and no approval gate here.
--
-- Additive: no existing table changes.
-- =====================================================================
CREATE TABLE "requisition_sourcing_briefs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"requisition_id" uuid NOT NULL,
	-- sourcingSpecSchema (packages/api-types/src/requisition-sourcing-brief.ts).
	"spec" jsonb NOT NULL,
	-- Provenance of the last AI draft; null when written by hand.
	"model" text,
	"prompt_version" text,
	-- Who last saved it by hand; null when the last write was an AI draft.
	"edited_by_membership_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uniq_requisition_sourcing_briefs_tenant_id_id" UNIQUE("tenant_id","id"),
	CONSTRAINT "uniq_requisition_sourcing_briefs_per_requisition" UNIQUE("tenant_id","requisition_id"),
	CONSTRAINT "requisition_sourcing_briefs_spec_object_check" CHECK (jsonb_typeof("spec") = 'object')
);--> statement-breakpoint
ALTER TABLE "requisition_sourcing_briefs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

ALTER TABLE "requisition_sourcing_briefs" ADD CONSTRAINT "requisition_sourcing_briefs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requisition_sourcing_briefs" ADD CONSTRAINT "fk_requisition_sourcing_briefs_requisition" FOREIGN KEY ("tenant_id","requisition_id") REFERENCES "public"."requisitions"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "requisition_sourcing_briefs" ADD CONSTRAINT "fk_requisition_sourcing_briefs_edited_by" FOREIGN KEY ("tenant_id","edited_by_membership_id") REFERENCES "public"."tenant_user_memberships"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

CREATE POLICY "tenant_isolation" ON "requisition_sourcing_briefs" AS PERMISSIVE FOR ALL TO "authenticated" USING (tenant_id = current_tenant_id()) WITH CHECK (tenant_id = current_tenant_id());--> statement-breakpoint

ALTER TABLE public.requisition_sourcing_briefs FORCE ROW LEVEL SECURITY;--> statement-breakpoint

CREATE TRIGGER audit_requisition_sourcing_briefs
AFTER INSERT OR UPDATE OR DELETE ON public.requisition_sourcing_briefs
FOR EACH ROW EXECUTE FUNCTION public.audit_record_change();
