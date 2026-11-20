-- Sprint 5, M2-5-PST-01: post domain schema and credit ledger.
--
-- Design notes (M2-5-PST-01A):
--   * Nothing like a wallet, credit or post table existed before this
--     migration, so there is no structure to reuse or duplicate.
--   * A post belongs to an ACCOUNT (individual user, organisation or
--     institution), not only to the person who typed it. The account comes
--     from the session on the server, never from a request body.
--   * One posts table for all 15 types. Type-specific fields live in the
--     details jsonb column and are described by the post-type catalog
--     (PST-02), so adding or changing a field never needs a migration.
--   * Attachments are references to files kept by the file/media service
--     (PST-03). No file content is stored in these tables.
--   * The credit ledger is append-only, like audit_log. A balance is the sum
--     of the ledger rows of one account; there is no balance column that
--     could be edited. Drafts never write a ledger row; the one debit for a
--     publish is written in the same transaction as the publish (PST-05) and
--     the database refuses a second one for the same post.
--   * account_type + account_id is a pointer into three different tables
--     (users, organizations, institutions), so it cannot be a foreign key.
--     The server checks it against the session; the trigger below checks that
--     a ledger row and its post name the same account.

-- ---------------------------------------------------------------------------
-- 1) posts
-- ---------------------------------------------------------------------------
CREATE TABLE "posts" (
  "id"           uuid         NOT NULL DEFAULT gen_random_uuid(),
  "account_type" varchar(20)  NOT NULL,
  "account_id"   uuid         NOT NULL,
  "author_id"    uuid         NOT NULL,
  "post_type"    varchar(40)  NOT NULL,
  "status"       varchar(10)  NOT NULL DEFAULT 'draft',
  "title"        varchar(255),
  "body"         text,
  "details"      jsonb        NOT NULL DEFAULT '{}',
  "published_at" timestamptz,
  "deleted_at"   timestamptz,
  "created_at"   timestamptz  NOT NULL DEFAULT now(),
  "updated_at"   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "posts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "posts_author_id_fkey"
    FOREIGN KEY ("author_id") REFERENCES "users"("user_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "posts_account_type_check"
    CHECK ("account_type" IN ('individual', 'organization', 'institution')),
  -- The 15 universal post types (Master Development Document 3.1.2). Stable
  -- codes, not display labels; the labels belong to the catalog.
  CONSTRAINT "posts_post_type_check" CHECK ("post_type" IN (
    'ug_stem_project', 'pg_project', 'thesis', 'research_paper',
    'startup_idea', 'startup_venture', 'problem_statement',
    'internship_opening', 'job_opening', 'freelance_gig', 'mentor_opportunity',
    'hackathon', 'challenge_competition', 'funding_opportunity', 'lab_resource'
  )),
  CONSTRAINT "posts_status_check" CHECK ("status" IN ('draft', 'published')),
  -- A draft may be half empty; a published post may not.
  CONSTRAINT "posts_published_complete_check" CHECK (
    "status" = 'draft'
    OR ("title" IS NOT NULL AND length(btrim("title")) > 0
        AND "published_at" IS NOT NULL)
  ),
  CONSTRAINT "posts_draft_has_no_published_at_check" CHECK (
    "status" = 'published' OR "published_at" IS NULL
  ),
  CONSTRAINT "posts_details_is_object_check"
    CHECK (jsonb_typeof("details") = 'object')
);

-- "My drafts / my posts" for one account, newest first.
CREATE INDEX "posts_account_status_idx"
  ON "posts"("account_type", "account_id", "status", "updated_at" DESC)
  WHERE "deleted_at" IS NULL;
-- Feed by type, newest published first.
CREATE INDEX "posts_type_published_idx"
  ON "posts"("post_type", "published_at" DESC)
  WHERE "status" = 'published' AND "deleted_at" IS NULL;
CREATE INDEX "posts_author_id_idx" ON "posts"("author_id");

-- ---------------------------------------------------------------------------
-- 2) post_attachments: references only
-- ---------------------------------------------------------------------------
CREATE TABLE "post_attachments" (
  "id"           uuid         NOT NULL DEFAULT gen_random_uuid(),
  "post_id"      uuid         NOT NULL,
  "storage_ref"  varchar(500) NOT NULL,
  "file_name"    varchar(255) NOT NULL,
  "content_type" varchar(100) NOT NULL,
  "size_bytes"   integer      NOT NULL,
  "uploaded_by"  uuid         NOT NULL,
  "created_at"   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "post_attachments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "post_attachments_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "post_attachments_uploaded_by_fkey"
    FOREIGN KEY ("uploaded_by") REFERENCES "users"("user_id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "post_attachments_size_check" CHECK ("size_bytes" > 0)
);
CREATE UNIQUE INDEX "post_attachments_post_id_storage_ref_key"
  ON "post_attachments"("post_id", "storage_ref");

-- ---------------------------------------------------------------------------
-- 3) credit_ledger: append-only
-- ---------------------------------------------------------------------------
CREATE TABLE "credit_ledger" (
  "id"           uuid         NOT NULL DEFAULT gen_random_uuid(),
  "account_type" varchar(20)  NOT NULL,
  "account_id"   uuid         NOT NULL,
  -- + credits in, - credits out. A publish costs exactly one credit: -1.
  "amount"       integer      NOT NULL,
  "reason"       varchar(20)  NOT NULL,
  "post_id"      uuid,
  -- Who caused the row (a user, or a platform admin for an adjustment). Not a
  -- foreign key: admins live in platform_admins.
  "created_by"   uuid,
  "created_at"   timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "credit_ledger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "credit_ledger_post_id_fkey"
    FOREIGN KEY ("post_id") REFERENCES "posts"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "credit_ledger_account_type_check"
    CHECK ("account_type" IN ('individual', 'organization', 'institution')),
  CONSTRAINT "credit_ledger_reason_check"
    CHECK ("reason" IN ('publish', 'top_up', 'dev_seed', 'refund', 'adjustment')),
  CONSTRAINT "credit_ledger_amount_not_zero_check" CHECK ("amount" <> 0),
  -- A publish row is exactly one credit out and names its post.
  CONSTRAINT "credit_ledger_publish_check" CHECK (
    "reason" <> 'publish' OR ("amount" = -1 AND "post_id" IS NOT NULL)
  ),
  -- Credits coming in are positive.
  CONSTRAINT "credit_ledger_credit_in_check" CHECK (
    "reason" NOT IN ('top_up', 'dev_seed') OR "amount" > 0
  )
);

CREATE INDEX "credit_ledger_account_idx"
  ON "credit_ledger"("account_type", "account_id", "created_at");
CREATE INDEX "credit_ledger_post_id_idx" ON "credit_ledger"("post_id");
-- One publish debit per post, ever: a retry or a double click cannot charge twice.
CREATE UNIQUE INDEX "credit_ledger_one_publish_debit_key"
  ON "credit_ledger"("post_id") WHERE "reason" = 'publish';

-- Append-only: no UPDATE, no DELETE (same rule as audit_log).
CREATE OR REPLACE FUNCTION forbid_credit_ledger_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'credit_ledger is append-only: % is not allowed', TG_OP;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_ledger_append_only
  BEFORE UPDATE OR DELETE ON "credit_ledger"
  FOR EACH ROW EXECUTE FUNCTION forbid_credit_ledger_mutation();

-- A publish debit must name a PUBLISHED post of the SAME account. This is the
-- database-level guard for "drafts never cost credits" and for account
-- separation, whatever the application does.
CREATE OR REPLACE FUNCTION check_credit_ledger_publish() RETURNS trigger AS $$
DECLARE
  p "posts"%ROWTYPE;
BEGIN
  IF NEW."reason" = 'publish' THEN
    SELECT * INTO p FROM "posts" WHERE "id" = NEW."post_id";
    IF NOT FOUND THEN
      RAISE EXCEPTION 'credit_ledger: post % does not exist', NEW."post_id";
    END IF;
    IF p."status" <> 'published' THEN
      RAISE EXCEPTION 'credit_ledger: a draft post cannot be charged';
    END IF;
    IF p."account_type" <> NEW."account_type" OR p."account_id" <> NEW."account_id" THEN
      RAISE EXCEPTION 'credit_ledger: the debit must be on the post''s own account';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER credit_ledger_publish_guard
  BEFORE INSERT ON "credit_ledger"
  FOR EACH ROW EXECUTE FUNCTION check_credit_ledger_publish();

-- Balance of one account = sum of its ledger rows. A view, so there is
-- nothing to keep in step and nothing to edit.
CREATE VIEW "credit_balances" AS
  SELECT "account_type", "account_id", sum("amount")::integer AS "balance"
  FROM "credit_ledger"
  GROUP BY "account_type", "account_id";
