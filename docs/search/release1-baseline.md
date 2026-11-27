# Search Release 1 Baseline

| | |
| --- | --- |
| Date | 2026-11-24 (final measurement) |
| Branch | `feature/search-release-1` |
| Runtime fix | `269b289a` — repair stale read-model aliases on worker start |
| Environment | Local Docker; separate DB `i2hub_bench`; `OPENSEARCH_INDEX_PREFIX=i2hub-bench`; one OpenSearch node (2.19.1, 1 GB heap, 3 GB container) shared with the dev stack |
| Seed | Synthetic 100k people / 10k orgs / 1M posts dataset (the 1M benchmark scripts were later dropped; search speed is watched on staging and production instead) |

## Scope

End-to-end measurement of the Release 1 search path (OpenSearch primary, PostgreSQL fallback, privacy re-check on every hit) at launch-scale data volume. No staging or production data used. The worker ran in an isolated `async` container (`APP_ROLE=worker`) against the separate DB and index prefix; the HTTP target was an isolated `core` (`APP_ROLE=http`) on port 4101.

## Backfill

Once-per-index-version keyset walk with the Postgres advisory lock, batches of 200, delay 0, progress every 500 batches. Result:

```
search.backfill.done {"people":100000,"posts":1000000,"organisations":10000,"institutions":0,"skipped":false}
```

Duration: ~16 minutes for 1.11 M documents. Verified index counts: `i2hub-bench-people-v2` = 100,000; `i2hub-bench-posts-v2` = 1,000,000; `i2hub-bench-organisations-v2` = 10,000.

## Database-level measurements (2026-11-23)

- People fallback query (index-aligned shape, `u.username LIKE`): bitmap index scans on the name and username trigram indexes; 182.5 ms cold, ~21–93 ms warm on 100k users. The earlier 1.24 s result came from a mis-shaped query that did not use the trigram indexes and was corrected.
- Privacy re-check `sharedGroups`: 3.658 ms, index scans on education/employment.
- OpenSearch memory: ~1.2–1.5 GiB of the 3 GB container at 100k + 1 M documents.

## HTTP latency / zero-result rate (2026-11-24)

Command (historical — the `search-benchmark*` scripts were later removed; search speed is watched on staging and production instead):

```
BENCHMARK_BASE_URL=http://localhost:4101 \
BENCHMARK_REQUESTS=30 BENCHMARK_CONCURRENCY=4 \
node search-benchmark.mjs
```

Rate-limit buckets were reset immediately before the run. **0 errors and 0 zero-results on all four targets.**

| Target | p50 (ms) | p95 (ms) | p99 (ms) | Target p95 | Verdict |
| --- | ---: | ---: | ---: | ---: | --- |
| suggest | 31.9 | 1393.4 | 1456.3 | < 100 ms | **Fail** |
| people | 25.5 | 50.7 | 56.5 | < 250 ms | Pass |
| posts | 19.6 | 485.9 | 487.1 | < 250 ms | **Fail** |
| orgs | 26.2 | 82.7 | 83.7 | < 250 ms | Pass |

**Why the p95 spikes:** during this window the 300 ms OpenSearch search timeout fired on 19/30 suggest, 16/30 people, 19/30 posts and 9/30 orgs requests (`search.fallback *` in core logs). Those requests were served by the PostgreSQL fallback — which is why the zero-result rate stayed at 0 — but the fallback path plus a shared single-node cluster produced the tail latency. A single manual OpenSearch query took 237 ms once competing dev containers were stopped, confirming the 300 ms budget is tight at this scale on this host.

Two earlier runs are **discarded**, not averaged in: a 200-request run hit the signed-out per-IP rate limits (120/min results, 240/min suggest) and produced 100–200 HTTP 429s; a second run had the same problem because the rate keys were not cleared correctly.

## Go / No-Go

- **Correctness: GO.** 1.11 M documents indexed, clean backfill, 0 request errors, 0 zero-result searches, privacy re-check unchanged.
- **Latency: NO-GO on the p95 targets.** Suggest (1393 ms) and posts (486 ms) miss the <100 ms / <250 ms targets; only p50 meets target across all four.
- **Release decision: NO-GO for final performance sign-off on this harness.** This is a laptop-grade, single-node, shared environment and the query terms are worst-case (`person` matches ~100 k users, `benchmark` matches 1 M posts). The data is valid evidence that the fallback works, not that production p95 will meet target.

## Next actions before final sign-off

1. Re-run on an isolated OpenSearch cluster (three nodes or managed, ≥2 GB heap) with no competing services. Reset rate buckets or use a signed-in test session with higher limits so 429s never enter the sample.
2. Measure with a realistic query mix (short prefix, exact name, rare term) as well as the high-frequency terms used here.
3. Decide whether to raise `OS_SEARCH_TIMEOUT_MS` (currently 300 ms) after measuring; fallback protects availability but hurts p95 when the engine is merely slow.
4. Consider query shaping for very common terms (fewer `should` clauses / term + prefix only) to reduce scoring cost on the people index.

## Resolved staging incident (24 Nov 2026)

Staging search returned no people for short prefixes. Root cause: aliases still pointed at `*-v1` indexes created before the prefix analyzers existed; the fully populated `*-v2` indexes were never activated because the alias swap failed with `alias has more than one write index`. Fixed by repairing the alias state on staging and changing `ensureAlias` to move an existing alias to the current versioned index atomically. Verified live: `q=ar&kind=people` returns 16 KB of hits, suggest 16 KB; posts and orgs unaffected.
