-- Optimistic locking for posts. Two people editing the same post must not
-- silently overwrite each other: a writer reads the version, then updates with
-- "WHERE id = ? AND version = ?" and treats zero rows as a conflict.
-- The database bumps the version itself, so no code path can forget to.
ALTER TABLE "posts" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

CREATE OR REPLACE FUNCTION bump_post_version() RETURNS trigger AS $$
BEGIN
  NEW."version" := OLD."version" + 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER posts_bump_version
  BEFORE UPDATE ON "posts"
  FOR EACH ROW EXECUTE FUNCTION bump_post_version();
