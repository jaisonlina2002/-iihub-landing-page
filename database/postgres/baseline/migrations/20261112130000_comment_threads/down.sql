-- Rolls back 20261112130000_comment_threads. Replies become ordinary comments
-- again (their rows and ids are kept; only the thread links are dropped).
DROP TRIGGER IF EXISTS "post_comments_reply_count_trg" ON "post_comments";
DROP FUNCTION IF EXISTS post_comments_reply_count();
DROP INDEX IF EXISTS "post_comments_reply_to_user_idx";
DROP INDEX IF EXISTS "post_comments_parent_idx";
DROP INDEX IF EXISTS "post_comments_replies_idx";
DROP INDEX IF EXISTS "post_comments_roots_idx";
ALTER TABLE "post_comments"
  DROP CONSTRAINT IF EXISTS "post_comments_reply_count_check",
  DROP CONSTRAINT IF EXISTS "post_comments_not_own_parent_check",
  DROP CONSTRAINT IF EXISTS "post_comments_reply_to_user_fkey",
  DROP CONSTRAINT IF EXISTS "post_comments_root_fkey",
  DROP CONSTRAINT IF EXISTS "post_comments_parent_fkey";
DROP INDEX IF EXISTS "post_comments_id_post_id_key";
ALTER TABLE "post_comments"
  DROP COLUMN IF EXISTS "reply_count",
  DROP COLUMN IF EXISTS "reply_to_user_id",
  DROP COLUMN IF EXISTS "root_id",
  DROP COLUMN IF EXISTS "parent_id";
