# Migration `20261127120000_pg_search_fts_and_unaccent`

Adds PostgreSQL full-text search and accent-folding support for `posts`, `users`, `organizations`, and `institutions`.

## Table Rewrite & Lock Warning (`posts.search_tsv`)
- `ALTER TABLE "posts" ADD COLUMN "search_tsv" tsvector GENERATED ALWAYS AS (...) STORED` acquires an **`ACCESS EXCLUSIVE` lock** and **rewrites the `posts` table** to populate the stored generated column.
- On a small table (staging / dev) this completes in milliseconds; on a large production table (1M+ posts), schedule a brief maintenance window or run during off-peak hours, and apply the GIN/trigram indexes afterward using `concurrent-indexes.sql` (`CREATE INDEX CONCURRENTLY` outside a transaction).

## Files
| File | Purpose |
|---|---|
| `migration.sql` | Extensions (`unaccent`, `pg_trgm`), `f_unaccent(text)`, `iihub_english` / `iihub_simple`, `posts.search_tsv`, and GIN/trigram indexes |
| `concurrent-indexes.sql` | Non-blocking `CREATE INDEX CONCURRENTLY` index statements for large live tables |
| `down.sql` | Drops the indexes, `search_tsv` column, TS configs, and `f_unaccent(text)` |
