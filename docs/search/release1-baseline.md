# Search Release 1 Baseline

| | |
| --- | --- |
| Date | 2026-11-23 |
| Branch | `feature/search-release-1` |
| Commit | `70b5e547ebe3ca4ba812b19336648add80ca3cda` (2d) + benchmark step commit |
| Environment | Local Docker (separate benchmark DB), CI idle before run |

## Scope

Benchmark run for Search Release 1 against a **separate seeded DB** (`i2hub_search_benchmark`) on local Docker Postgres. No staging data used.

## Seed

Script: `scripts/search-benchmark-seed.sql`

| Entity | Count |
| --- | ---: |
| People (users, active individual) | 100,000 |
| Posts (published, hackathon) | 1,000,000 |
| Organisations (approved) | 10,000 |

Seed applied with `ON CONFLICT DO NOTHING`; `ANALYZE` run after insert.

## OpenSearch Memory

Local OpenSearch container (`iihub-opensearch`, 3GB limit):

- Heap used: ~165 MiB / 1024 MiB max heap
- Container memory: ~1.18 GiB / 3 GiB (**39%**, under 3GB limit)

## EXPLAIN (ANALYZE, BUFFERS)

### People fallback query (Postgres, index-aligned shape)

Initial EXPLAIN used a mis-shaped query (`lower(username) LIKE`) that did not match `users_search_username_trgm_idx` and produced a 1.24s seq scan. The actual service query uses `u.username LIKE` (username is lowercase by constraint), which matches the trigram index.

Corrected representative query on 100k users used bitmap index scans on `users_search_name_trgm_idx` and `users_search_username_trgm_idx`:

- Execution Time: 182.521 ms (cold), ~21-93 ms in warm repeated runs
- Buffers: shared hit=491 read=58
- Plan: BitmapOr + Bitmap Index Scans, top-N heapsort

### Privacy re-check: sharedGroups (Postgres)

Representative `sharedGroups` query (1 viewer, 1 candidate) used index scans on `user_education_user_id_idx` and `user_employment_user_id_idx`.

- Execution Time: 3.658 ms
- Buffers: shared hit=4

## HTTP Latency / Zero-result

Not measured end-to-end in this session against a temporary core instance pointed at the benchmark DB. `scripts/search-benchmark.mjs` is provided for full HTTP benchmark. Run with:
- core API pointed at `i2hub_search_benchmark`
- separate `OPENSEARCH_INDEX_PREFIX` (e.g. `i2hub-bench`)
- `SEARCH_BACKFILL=on` for benchmark index build
- scripted requests for suggest/search with p50/p95/p99 and zero-result rate

## Go / No-Go

**Conditional go, pending full HTTP benchmark.**

- OpenSearch memory: **Go** (1.18 GiB / 3 GiB).
- Privacy re-check sharedGroups query: **Go** (3.7ms representative).
- People Postgres fallback (index-aligned shape): **Go** (182ms cold / ~21-93ms warm DB-level; bitmap trigram index scans).
- HTTP p50/p95/p99 and zero-result rate: **Pending** - run `scripts/search-benchmark.mjs` against benchmark env before final release sign-off.

## Next actions

1. Run full HTTP benchmark script against benchmark DB + dedicated OpenSearch prefix; capture p50/p95/p99, zero-result, Postgres load during privacy re-check.
2. Record final go/no-go after HTTP benchmark passes targets: typeahead <100ms, search <250ms p95.