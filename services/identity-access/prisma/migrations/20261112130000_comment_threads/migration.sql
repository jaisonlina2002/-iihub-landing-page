-- Threaded replies on post comments (reviews), Instagram style.
--
--   parent_id         the comment this one answers (NULL = a top-level comment)
--   root_id           the top-level comment of the conversation, so one indexed
--                     read returns a whole thread (NULL = top-level)
--   reply_to_user_id  whose comment was answered, for "Replying to @username"
--   reply_count       live replies under a top-level comment, kept by a trigger
--                     so listing a page of comments never runs count(*)
--
-- Existing rows keep their ids and become top-level comments (all new columns
-- are NULL / 0). A reply must belong to the same post as its parent and root:
-- the composite foreign keys below enforce it.
--
-- Deletion: a person deleting their own comment is a soft delete (deleted_at);
-- the row stays, so its replies keep their place under it. Account deletion
-- hard-deletes that person's comments; the foreign keys then clear only the
-- reference column (PostgreSQL 15+ column list), so other people's replies are
-- never deleted with it - they are shown as top-level comments instead.

ALTER TABLE "post_comments"
  ADD COLUMN "parent_id" UUID NULL,
  ADD COLUMN "root_id" UUID NULL,
  ADD COLUMN "reply_to_user_id" UUID NULL,
  ADD COLUMN "reply_count" INTEGER NOT NULL DEFAULT 0;

-- Target for the composite foreign keys (same post as the parent).
CREATE UNIQUE INDEX "post_comments_id_post_id_key" ON "post_comments" ("id", "post_id");

ALTER TABLE "post_comments"
  ADD CONSTRAINT "post_comments_parent_fkey"
    FOREIGN KEY ("parent_id", "post_id") REFERENCES "post_comments" ("id", "post_id")
    ON DELETE SET NULL ("parent_id"),
  ADD CONSTRAINT "post_comments_root_fkey"
    FOREIGN KEY ("root_id", "post_id") REFERENCES "post_comments" ("id", "post_id")
    ON DELETE SET NULL ("root_id"),
  ADD CONSTRAINT "post_comments_reply_to_user_fkey"
    FOREIGN KEY ("reply_to_user_id") REFERENCES "users" ("user_id") ON DELETE SET NULL,
  ADD CONSTRAINT "post_comments_not_own_parent_check"
    CHECK ("parent_id" IS DISTINCT FROM "id" AND "root_id" IS DISTINCT FROM "id"),
  ADD CONSTRAINT "post_comments_reply_count_check" CHECK ("reply_count" >= 0);

-- Top-level comments of a post, oldest first (keyset paged on created_at, id).
CREATE INDEX "post_comments_roots_idx" ON "post_comments" ("post_id", "created_at", "id")
  WHERE "root_id" IS NULL;
-- One conversation's replies, oldest first.
CREATE INDEX "post_comments_replies_idx" ON "post_comments" ("root_id", "created_at", "id")
  WHERE "root_id" IS NOT NULL;
-- Lookups the ON DELETE SET NULL actions run when a parent or a user goes.
CREATE INDEX "post_comments_parent_idx" ON "post_comments" ("parent_id") WHERE "parent_id" IS NOT NULL;
CREATE INDEX "post_comments_reply_to_user_idx" ON "post_comments" ("reply_to_user_id")
  WHERE "reply_to_user_id" IS NOT NULL;

-- reply_count on the top-level comment = its replies that are not deleted.
-- Covers a new reply, a soft delete (or undo), a hard delete, and a root_id
-- cleared by the foreign key when the conversation's first comment is removed.
CREATE OR REPLACE FUNCTION post_comments_reply_count() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.root_id IS NOT NULL AND NEW.deleted_at IS NULL THEN
      UPDATE post_comments SET reply_count = reply_count + 1 WHERE id = NEW.root_id;
    END IF;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.root_id IS NOT NULL AND OLD.deleted_at IS NULL THEN
      UPDATE post_comments SET reply_count = GREATEST(reply_count - 1, 0) WHERE id = OLD.root_id;
    END IF;
  ELSE
    IF OLD.root_id IS NOT NULL AND OLD.deleted_at IS NULL
       AND (NEW.deleted_at IS NOT NULL OR NEW.root_id IS DISTINCT FROM OLD.root_id) THEN
      UPDATE post_comments SET reply_count = GREATEST(reply_count - 1, 0) WHERE id = OLD.root_id;
    END IF;
    IF NEW.root_id IS NOT NULL AND NEW.deleted_at IS NULL
       AND (OLD.deleted_at IS NOT NULL OR NEW.root_id IS DISTINCT FROM OLD.root_id) THEN
      UPDATE post_comments SET reply_count = reply_count + 1 WHERE id = NEW.root_id;
    END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "post_comments_reply_count_trg"
  AFTER INSERT OR DELETE OR UPDATE OF "deleted_at", "root_id" ON "post_comments"
  FOR EACH ROW EXECUTE FUNCTION post_comments_reply_count();
