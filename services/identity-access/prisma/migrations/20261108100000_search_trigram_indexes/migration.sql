-- Search (Sprint 6): substring matches on names and titles use trigram GIN indexes so
-- "contains" stays an index lookup instead of a scan at millions of rows. pg_trgm is a
-- trusted extension, so the database owner may create it.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS users_search_name_trgm_idx
  ON users USING gin (lower(full_name) gin_trgm_ops)
  WHERE deleted_at IS NULL AND account_type = 'individual';
CREATE INDEX IF NOT EXISTS users_search_username_trgm_idx
  ON users USING gin (username gin_trgm_ops)
  WHERE deleted_at IS NULL AND account_type = 'individual';
CREATE INDEX IF NOT EXISTS posts_search_title_trgm_idx
  ON posts USING gin (lower(title) gin_trgm_ops)
  WHERE status = 'published' AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS organizations_search_name_trgm_idx
  ON organizations USING gin (lower(legal_name) gin_trgm_ops)
  WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS institutions_search_name_trgm_idx
  ON institutions USING gin (lower(name) gin_trgm_ops)
  WHERE deleted_at IS NULL;
