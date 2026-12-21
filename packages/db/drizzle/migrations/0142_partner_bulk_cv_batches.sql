-- =====================================================================
-- 0142_partner_bulk_cv_batches.sql — SRC-A3 / SRC-A4 (hand-written)
--
-- Two additions to the PC-2 bulk CV batch (0123), one migration:
--
--   source_detail    SRC-A3 "found on": the board a batch's CVs came from
--                    (naukri_resdex / linkedin_recruiter, the 0138 pattern).
--                    The drain copies it onto applications.source_detail of
--                    every application it creates. NULL = not from a search.
--
--   partner batches  SRC-A4: a partner portal user uploads several CVs for a
--                    requisition assigned to their partner org. Each file then
--                    goes through the SAME decision as a single partner
--                    submission (ownership claim, dedup, cooling-off). The
--                    batch records who (partner org + partner user) and on
--                    what basis (the partner's consent + ownership
--                    attestation, once per batch):
--                      partner_org_id                 the submitting org
--                      submitted_by_partner_user_id   the submitting user
--                      attested_at                    when they attested
--                    `attestation_version` (existing, NOT NULL) carries the
--                    partner consent version for a partner batch, and `basis`
--                    is 'partner_attested'.
--
-- uploaded_by_user_id stays NOT NULL: for a partner batch it is the partner's
-- auth user id (the JWT `sub`, exactly what the tRPC partner tier uses as the
-- actor). uploaded_by_membership_id is already nullable and is NULL for a
-- partner batch (a partner has no tenant membership).
--
-- Shape CHECK: a tenant batch ('recruiter_attested') has no partner columns
-- and no attested_at; a partner batch ('partner_attested') has both partner
-- columns and attested_at, and no membership. A tenant batch's membership
-- stays optional (the upload route records it when it finds one, and the 0123
-- FK nulls it if the membership is deleted), so "exactly one of membership /
-- partner user" is not enforced; "never both" is.
--
-- FKs: compound (tenant_id, x) onto the uniq_*_tenant_id_id keys (0025
-- style). ON DELETE RESTRICT, not the SET NULL the applications partner
-- columns use (0113): a SET NULL would break the shape CHECK. partner_orgs
-- are already RESTRICT-referenced by candidate_ownership_claims, and partner
-- users are deactivated, not deleted, so this adds no new blocker in practice.
--
-- Existing rows are all 'recruiter_attested' with every new column NULL, so
-- they satisfy every new CHECK. RLS is unchanged (tenant_isolation, FORCE) —
-- partner-org scoping is the explicit partner_org_id predicate every partner
-- read applies, the same rule as every other partner table (trpc-core.ts).
-- =====================================================================

ALTER TABLE "bulk_cv_batches" ADD COLUMN "source_detail" text;--> statement-breakpoint
ALTER TABLE "bulk_cv_batches" ADD COLUMN "partner_org_id" uuid;--> statement-breakpoint
ALTER TABLE "bulk_cv_batches" ADD COLUMN "submitted_by_partner_user_id" uuid;--> statement-breakpoint
ALTER TABLE "bulk_cv_batches" ADD COLUMN "attested_at" timestamp with time zone;--> statement-breakpoint

ALTER TABLE "bulk_cv_batches" ADD CONSTRAINT "bulk_cv_batches_source_detail_check" CHECK ("source_detail" IS NULL OR "source_detail" ~ '^[a-z0-9_]{1,40}$');--> statement-breakpoint

ALTER TABLE "bulk_cv_batches" DROP CONSTRAINT "bulk_cv_batches_basis_check";--> statement-breakpoint
ALTER TABLE "bulk_cv_batches" ADD CONSTRAINT "bulk_cv_batches_basis_check" CHECK ("basis" IN ('recruiter_attested', 'partner_attested'));--> statement-breakpoint

ALTER TABLE "bulk_cv_batches" ADD CONSTRAINT "bulk_cv_batches_submitter_shape_check" CHECK (
	("basis" = 'recruiter_attested'
		AND "partner_org_id" IS NULL
		AND "submitted_by_partner_user_id" IS NULL
		AND "attested_at" IS NULL)
	OR ("basis" = 'partner_attested'
		AND "partner_org_id" IS NOT NULL
		AND "submitted_by_partner_user_id" IS NOT NULL
		AND "attested_at" IS NOT NULL
		AND "uploaded_by_membership_id" IS NULL)
);--> statement-breakpoint

ALTER TABLE "bulk_cv_batches" ADD CONSTRAINT "fk_bulk_cv_batches_partner_org" FOREIGN KEY ("tenant_id","partner_org_id") REFERENCES "public"."partner_orgs"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bulk_cv_batches" ADD CONSTRAINT "fk_bulk_cv_batches_partner_user" FOREIGN KEY ("tenant_id","submitted_by_partner_user_id") REFERENCES "public"."partner_users"("tenant_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint

-- The partner portal's "my batches on this requisition" read.
CREATE INDEX "idx_bulk_cv_batches_partner" ON "bulk_cv_batches" USING btree ("tenant_id","partner_org_id","requisition_id","created_at") WHERE "partner_org_id" IS NOT NULL;
