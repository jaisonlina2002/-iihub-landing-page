# Migration `20261128030000_pg_search_author_name_gin`

Adds a partial GIN index `users_search_simple_name_tsv_idx` on
`to_tsvector('iihub_simple', coalesce("full_name", ''))` for active, non-deleted
users so `postsPostgres` can match author names via an indexable `UNION` branch
instead of a cross-table `OR` sequential scan.

## Files

| File | Purpose |
| :--- | :--- |
| `migration.sql` | Creates `users_search_simple_name_tsv_idx`. |
| `concurrent-indexes.sql` | `CREATE INDEX CONCURRENTLY` variant for live tables. |
| `down.sql` | Drops `users_search_simple_name_tsv_idx`. |
