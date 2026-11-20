-- Likes, reshares and comments on published posts. A like and a reshare are
-- one row per (post, person), so the database - not the code - stops a double
-- count. A comment is soft-deleted so a thread never loses its place.
CREATE TABLE "post_likes" (
  "post_id"    UUID        NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "user_id"    UUID        NOT NULL REFERENCES "users"("user_id"),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("post_id", "user_id")
);

CREATE TABLE "post_reshares" (
  "post_id"    UUID        NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "user_id"    UUID        NOT NULL REFERENCES "users"("user_id"),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY ("post_id", "user_id")
);

CREATE TABLE "post_comments" (
  "id"         UUID        NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  "post_id"    UUID        NOT NULL REFERENCES "posts"("id") ON DELETE CASCADE,
  "author_id"  UUID        NOT NULL REFERENCES "users"("user_id"),
  "body"       VARCHAR(1000) NOT NULL CHECK (length(btrim("body")) > 0),
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "deleted_at" TIMESTAMPTZ
);
CREATE INDEX "post_comments_post_id_created_at_idx" ON "post_comments"("post_id", "created_at");
CREATE INDEX "post_likes_user_id_idx" ON "post_likes"("user_id");
