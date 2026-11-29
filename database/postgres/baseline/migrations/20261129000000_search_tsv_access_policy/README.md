# Search tsvector access-policy alignment

Aligns the generated `posts.search_tsv` column with the backend `isNdaGated()` rule
(Phase 1a): NDA-gated posts (accessPolicy = NDA_REQUIRED, or legacy gated) have
their body excluded from full-text search. Uses JSONB `?` operator to distinguish
key presence from value, failing closed on invalid/empty/whitespace/null values.

## Locking note
`DROP COLUMN` + `ADD COLUMN ... STORED` rewrites the `posts` table with an
ACCESS EXCLUSIVE lock. Run during a maintenance window. Index rebuild via
`CREATE INDEX` (not CONCURRENTLY) is in-transaction; for large tables use
`concurrent-indexes.sql` pattern outside the transaction.

## Rollback
See `down.sql`. Same cost as forward migration.