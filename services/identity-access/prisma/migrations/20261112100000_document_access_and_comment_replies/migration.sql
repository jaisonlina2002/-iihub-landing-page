-- Document access control (Update 2) and threaded comment replies (Update 4).
--
-- Hand-written; apply with `prisma migrate deploy`, never `prisma migrate dev`
-- (docs/engineering-baseline.md, rule 11).
--
-- Locking: every ADD COLUMN below is metadata-only (nullable, or a constant
-- default). The CHECK constraints are added NOT VALID and then validated, which
-- takes SHARE UPDATE EXCLUSIVE and does not block writes. The CREATE INDEX
-- statements on post_comments take a SHARE lock and block writes while they
-- build. At 5M comments, run them by hand with CREATE INDEX CONCURRENTLY before
-- deploying instead; IF NOT EXISTS then makes this file skip them.

-- ---------------------------------------------------------------------------
-- 1. Per-file access: 'open' (today's behaviour, the default) or 'on_request'.
-- ---------------------------------------------------------------------------
ALTER TABLE "post_attachments"
  ADD COLUMN "access" varchar(12) NOT NULL DEFAULT 'open';

ALTER TABLE "post_attachments"
  ADD CONSTRAINT "post_attachments_access_check"
  CHECK ("access" IN ('open', 'on_request')) NOT VALID;
ALTER TABLE "post_attachments" VALIDATE CONSTRAINT "post_attachments_access_check";

-- ---------------------------------------------------------------------------
-- 2. Access requests: one row per (attachment, requester).
-- ---------------------------------------------------------------------------
CREATE TABLE "document_access_requests" (
  "id"                 uuid         NOT NULL DEFAULT gen_random_uuid(),
  "attachment_id"      uuid         NOT NULL,
  "post_id"            uuid         NOT NULL,
  "owner_account_type" varchar(20)  NOT NULL,
  "owner_account_id"   uuid         NOT NULL,
  "requester_id"       uuid         NOT NULL,
  "status"             varchar(10)  NOT NULL DEFAULT 'pending',
  "decided_by"         uuid,
  "decided_at"         timestamptz,
  "created_at"         timestamptz  NOT NULL DEFAULT now(),
  "updated_at"         timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "document_access_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "document_access_requests_status_check"
    CHECK ("status" IN ('pending', 'approved', 'rejected', 'revoked')),
  CONSTRAINT "document_access_requests_owner_type_check"
    CHECK ("owner_account_type" IN ('individual', 'organization', 'institution')),
  -- A decided row says who decided and when; a pending row has neither.
  CONSTRAINT "document_access_requests_decision_check"
    CHECK (("status" = 'pending') = ("decided_at" IS NULL)),
  CONSTRAINT "document_access_requests_attachment_id_fkey"
    FOREIGN KEY ("attachment_id") REFERENCES "post_attachments"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "document_access_requests_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "document_access_requests_requester_id_fkey"
    FOREIGN KEY ("requester_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The requester's own row for a file (request, status, token, download) and
-- the attachment FK cascade.
CREATE UNIQUE INDEX "document_access_requests_attachment_id_requester_id_key"
  ON "document_access_requests" ("attachment_id", "requester_id");

-- The owner's inbox: GET /api/document-access/requests?status=..., newest
-- first, keyset on (created_at, id).
CREATE INDEX "document_access_requests_owner_inbox_idx"
  ON "document_access_requests"
  ("owner_account_type", "owner_account_id", "status", "created_at" DESC, "id" DESC);

-- Account deletion (requester side) and the posts FK cascade.
CREATE INDEX "document_access_requests_requester_id_idx"
  ON "document_access_requests" ("requester_id");
CREATE INDEX "document_access_requests_post_id_idx"
  ON "document_access_requests" ("post_id");

-- ---------------------------------------------------------------------------
-- 3. Comment replies: one level, parent_id points at the top-level comment.
-- ---------------------------------------------------------------------------
ALTER TABLE "post_comments" ADD COLUMN "parent_id" uuid;

-- Hard-deleting a comment (account deletion) takes its replies with it, so a
-- thread never points at a row that is gone. Soft deletes do not cascade.
ALTER TABLE "post_comments"
  ADD CONSTRAINT "post_comments_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "post_comments"("id") ON DELETE CASCADE ON UPDATE CASCADE
  NOT VALID;
ALTER TABLE "post_comments" VALIDATE CONSTRAINT "post_comments_parent_id_fkey";

-- A reply is never its own parent (deeper nesting is refused in the service,
-- which stores a reply-to-a-reply under the same root).
ALTER TABLE "post_comments"
  ADD CONSTRAINT "post_comments_parent_not_self_check"
  CHECK ("parent_id" IS NULL OR "parent_id" <> "id") NOT VALID;
ALTER TABLE "post_comments" VALIDATE CONSTRAINT "post_comments_parent_not_self_check";

-- Top-level comments of a post, oldest first, keyset on (created_at, id).
-- Replaces post_comments_post_id_created_at_idx for the list; that index stays
-- for the existing count and activity queries.
CREATE INDEX IF NOT EXISTS "post_comments_top_level_idx"
  ON "post_comments" ("post_id", "created_at", "id")
  WHERE "parent_id" IS NULL AND "deleted_at" IS NULL;

-- Replies of one comment (list, reply counts, thread participants) and the
-- parent FK cascade. Partial on parent_id IS NOT NULL, so the ~all top-level
-- rows are not indexed; it still serves "parent_id = $1" because that implies
-- NOT NULL. Not partial on deleted_at: the cascade must find deleted replies.
CREATE INDEX IF NOT EXISTS "post_comments_replies_idx"
  ON "post_comments" ("parent_id", "created_at", "id")
  WHERE "parent_id" IS NOT NULL;
