-- NDA gating for IP-protected posts (project plan objective #5, Phase 2).
--
-- Hand-written; apply with `prisma migrate deploy`, never `prisma migrate dev`
-- (docs/engineering-baseline.md, rule 11).
--
-- A post whose IP status is "Ready for patent" or "Patented" keeps its body
-- and files out of every feed response until the reader signs an NDA and the
-- post's owner approves it. One row per (post, signer): pending -> approved |
-- revoked; a revoked signer may sign again (back to pending).
--
-- Locking: CREATE TABLE takes SHARE locks only on its own new relation; the
-- indexes below are on that new table too, so no existing write is blocked.

CREATE TABLE "nda_agreements" (
  "id"                 uuid         NOT NULL DEFAULT gen_random_uuid(),
  "post_id"            uuid         NOT NULL,
  "owner_account_type" varchar(20)  NOT NULL,
  "owner_account_id"   uuid         NOT NULL,
  "signer_id"          uuid         NOT NULL,
  "signature"          varchar(200) NOT NULL,
  "status"             varchar(10)  NOT NULL DEFAULT 'pending',
  "decided_by"         uuid,
  "decided_at"         timestamptz,
  "created_at"         timestamptz  NOT NULL DEFAULT now(),
  "updated_at"         timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "nda_agreements_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "nda_agreements_status_check"
    CHECK ("status" IN ('pending', 'approved', 'revoked')),
  CONSTRAINT "nda_agreements_owner_type_check"
    CHECK ("owner_account_type" IN ('individual', 'organization', 'institution')),
  -- A decided row says who decided and when; a pending row has neither.
  CONSTRAINT "nda_agreements_decision_check"
    CHECK (("status" = 'pending') = ("decided_at" IS NULL)),
  -- The signature is typed text, never empty, never longer than the form allows.
  CONSTRAINT "nda_agreements_signature_check"
    CHECK (length(btrim("signature")) > 0 AND length("signature") <= 200),
  CONSTRAINT "nda_agreements_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "nda_agreements_signer_id_fkey"
    FOREIGN KEY ("signer_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- One NDA per person per post (re-signing updates the one row).
CREATE UNIQUE INDEX "nda_agreements_post_id_signer_id_key"
  ON "nda_agreements" ("post_id", "signer_id");

-- The owner's inbox: GET /api/nda/requests?status=..., newest first,
-- keyset on (created_at, id) - the same walk as document_access_requests.
CREATE INDEX "nda_agreements_owner_inbox_idx"
  ON "nda_agreements"
  ("owner_account_type", "owner_account_id", "status", "created_at" DESC, "id" DESC);

-- "has this reader signed?" for one post (the feed gate) and the signer's
-- own rows.
CREATE INDEX "nda_agreements_post_id_idx" ON "nda_agreements" ("post_id");
CREATE INDEX "nda_agreements_signer_id_idx" ON "nda_agreements" ("signer_id");
