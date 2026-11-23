# I2HUB Search Platform — Final Architecture

> **Superseded on engine and cache (22 November 2026).** The engine choice below (Meilisearch) was replaced by **OpenSearch**, with PostgreSQL as the automatic fallback, and Valkey was replaced by **Redis**. REST stays the API style. The current plan is `search-production-plan.md`; the directory, index and privacy research in this file still applies.

**Status:** Architecture finalised from your answers to the 37 questions in `search-engine-architecture-discovery.md` §11 (research report, removed 21 Nov 2026; still in git history). **No implementation has started.**
**Date:** 12 November 2026
**Inputs:** your answers to all 37 questions (12 Nov 2026) · `search-engine-architecture-discovery.md` (the data-ownership audit) and `search-platform-discovery.md` (the earlier assessment), both (research report, removed 21 Nov 2026; still in git history)

**Tag legend:** **[V]** verified from the repo or a live database · **[R]** recommendation · **[P]** proposed answer to a sub-question you left open, **pending your confirmation**.

---

# 0. Executive summary

## 0.1 What your answers decide

| # | Decision | Direct consequence |
| --- | --- | --- |
| Q1 | **C** — limited anonymous search | A public, unauthenticated search path with its own rate limit and no personalisation. Needs a definition — see §5.2 |
| Q2 | **C** — global search + category pages | One grouped endpoint plus per-category endpoints |
| Q3 | **C** — preserve existing, add enhanced | `GET /api/search` keeps its exact contract; new endpoints alongside. **Zero frontend breakage** |
| Q4 | **A** — 15 / 30 | Unchanged |
| Q5 | **A** — same categories and filters in both | One filter model, two presentations |
| Q6 | **D** — all of the above | Typo tolerance + user-selectable corrections + an admin-managed synonym table |
| Q7 | **C** — all six categories in release 1 | **The largest possible scope.** Six indexes, three master directories |
| Q8 | **D** — all levels + radius | **PostGIS is now mandatory** |
| Q9 | **A** — canonical skill master with aliases | `skillCatalog.ts` becomes a table |
| Q10 | **C** — legal name + display name + aliases | Three fields on `organizations` plus an alias table |
| Q11 | **B** — peer reviews are separate entities | **A new entity** (`peer_reviews`) with ratings and subjects |
| Q12 | **B** — custom visibility visible to permitted users | The search API must evaluate visibility per candidate — **and this depends on Phases 2–4** |
| Q13/Q14 | **B / A** — English + Tamil script | `name_ta` columns, Tamil aliases, a Tamil locale in the engine |
| Q15 | **C** — transliteration for locations and institutions | A Latin fallback path that makes the engine's Tamil limits survivable |
| Q16 | **C** — cross-language out of scope | No translation layer, no multilingual embedder in release 1 |
| Q17 | **C** — user-switchable relevance/recency | Two sort modes for posts |
| Q18 | *signals listed, priority open* | **Proposed priority in §6.3** |
| Q19 | **C** — verified = boost **and** filter | Verified is a facet and a ranking signal |
| Q20 | **B** — name, headline, current role, organisation | **Requires re-adding a `headline` column that was deliberately removed** — see §2.3 |
| Q21 | **C** — hybrid ownership | Government data seeds; I2HUB corrections win |
| Q22 | **C** — auto-link high confidence, review the rest | An alias resolver with a confidence threshold and a review queue |
| Q23 | **C** — consolidate employment | One canonical person↔organisation table — §2.4 |
| Q24 | **B** — unapproved orgs visible to their own admins | An admin-scoped search path, never in public results |
| Q25 | **C** — design for production from the start | The compose becomes the production reference topology |
| Q26 | **A** — internal dev team | **Operational simplicity becomes a hard constraint.** This is what rules out OpenSearch |
| Q27 | **C** — DB backups + rebuildable index + runbooks | §7.2 |
| Q28 | **D** — recommend a self-hosted stack | **Prometheus + Grafana + Loki** — §7.3 |
| Q29 | *figures not supplied* | **Instrument first** + a design envelope — §7.4 |
| Q30 | **C** — open-source product | Permissive licences preferred. **Rules out Typesense (GPL-3) and MongoDB-native search (SSPL)** |
| Q31 | **C** — hosted to third parties possible later | SSPL §13 becomes live; ELv2/AGPL stay out permanently |
| Q32 | **A** — OSM, subject to ODbL | OSM geometry in a separate schema — §4.8 |
| Q33 | **A** — AISHE, after licence verification | A verification step before ingestion |
| Q34 | **A** — removal part of the deletion workflow | The erasure path **waits for index confirmation** — §2.6 |
| Q35 | **C** — messaging undecided | The index layer is designed to accept a `messages` index later — §3.5 |
| Q36 | **C** — post types now, vertical later | Jobs stay as post types in release 1 |
| Q37 | *open-ended* | The index layer is per-entity and additive — §3.5 |

## 0.2 The final recommendation

**PostgreSQL 16 + PostGIS as the source of truth and the authorisation layer · Meilisearch (MIT) as a rebuildable derived index · a transactional outbox as the sync mechanism.**

```
   ┌─────────────────────────────────────────────────────────────────────────────┐
   │  PostgreSQL 16 + PostGIS  ──  source of truth  ──  authorisation layer      │
   │  users · organisations · institutions · locations · skills · posts          │
   │  peer_reviews · employment · +  search_index_jobs (outbox)                 │
   └───────────────┬───────────────────────────────────────┬─────────────────────┘
                   │ same transaction                      │ same transaction
                   ▼                                       ▼
        ┌──────────────────────┐                 ┌──────────────────────────┐
        │  search_index_jobs   │──── worker ────►│  Meilisearch (MIT)       │
        │  (durable outbox)    │   SKIP LOCKED   │  6 indexes               │
        └──────────────────────┘   + retry       │  candidate generator ONLY │
        └──────────────────────┘   + dead letter └──────────────────────────┘
                                        │
                                        ▼
        ┌───────────────────────────────────────────────────────────────┐
        │  Search API  ──  engine returns candidate ids                 │
        │      1. re-check EVERY visibility / block / status rule      │
        │         against Postgres  ← authorisation, never delegated  │
        │      2. re-score with I2HUB signals (connections, shared org)│
        │      3. per-kind sort, truncate, respond                     │
        └───────────────────────────────────────────────────────────────┘
```

**Why this, given your answers:** Q30 (open-source product) + Q26 (dev team self-manages) make **operational weight and licence permissiveness the dominant criteria**, and Q7 (all six categories) + Q13 (Tamil) make **multilingual tokenisation** the dominant functional one. Meilisearch wins on both; OpenSearch wins on Tamil stemming but loses on operational weight; Typesense and MongoDB-native search lose on licence; Postgres-only loses on typo tolerance, synonyms and field weighting. **[R]**

## 0.3 The three things your answers surfaced that need attention

**1. Release 1 is now a multi-quarter programme, and it is data-bound.** **[R]**
Q7=C + Q8=D + Q9=A + Q11=B together mean release 1 needs **three master directories** (locations with geometry, institutions, skills), **two alias tables**, **one new entity** (peer reviews), and **one consolidated employment model** — before a single search feature ships. The engine is the easy 15% of this. Phases 2–4 are the long poles and they are gated on **external dataset ingestion** and **two licence verifications** (Q32, Q33). This is worth knowing before release 1 is committed to a date.

**2. Q12=B creates a hard dependency that is easy to miss.** **[R]**
Making custom-visibility profiles visible to permitted users means the search API must decide, per candidate, whether the viewer shares a **college**, **school** or **work** context with the target. That check needs **canonical institution and organisation links** — which is Phase 3 and Phase 4. **Q12=B cannot be implemented before the master directories exist.** It is not a ranking feature; it is a data dependency.

**3. The one engine risk that could still flip the decision is Tamil stemming.** **[V]**
Meilisearch's Charabia has **no dedicated Tamil pipeline** — no Tamil stemmer, no Tamil stopword list. Lucene does (`TamilAnalyzer`, since Lucene 9.0, with a Tamil Snowball stemmer and a TamilNLP stopword list). Meilisearch *does* accept Tamil as a locale in `localizedAttributes`, and Tamil uses spaces, so base-form matching works — but **inflected Tamil forms will not collapse**. This is survivable for place and institution names (nouns) and weak for Tamil prose. **§3.2 states the mitigation and the validation gate.** If the validation gate fails, **OpenSearch becomes the engine** and the operational cost in §7 must be re-absorbed.

## 0.4 The five proposed answers to your open sub-questions

Each is marked **[P]** and needs a one-word confirmation.

| # | Open sub-question | Proposed answer |
| --- | --- | --- |
| Q12 | Should visibility changes take effect immediately in search? | **Yes, effectively — because the API re-checks against Postgres on every result.** A stale index can only over-include, and the API filters it out. The index converges within a bounded window (target ≤60 s) and a nightly reconciliation guarantees it. No synchronous engine call on a settings save. |
| Q18 | Which people-ranking signals, in what priority? | **All seven**, ordered: (1) text/name relevance, (2) mutual connections, (3) same institution or organisation, (4) verified profile, (5) recently active, (6) profile completeness. §6.3. |
| Q19 | Should popularity or member count affect ranking? | **A modest boost only, never above relevance.** It breaks ties between equally relevant results; it never promotes a weaker match. |
| Q29 | What scale should we design for? | **Instrument first, then size.** Fix the engine's shape now against the design envelope in §7.4; revisit the shard/replica configuration when measured numbers arrive. |
| Q35 | Should users search their own message history? | **Out of scope for release 1**, but the index structure must not foreclose it (§3.5). And: **store messages in PostgreSQL**, not MongoDB — see §3.6. |
| Q37 | Which other modules need search? | Events, Groups/Communities, Mentoring, Courses/learning resources, Organisation services, plus the geo module in flight. §3.5 makes each of them **one table + one document builder + one index**, with no change to the engine, the API shape or the sync machinery. |

---

# 1. Decision log

## 1.1 Your answers, verbatim in effect

| Q | Answer | Q | Answer | Q | Answer |
| --- | --- | --- | --- | --- | --- |
| 1 | C | 14 | A | 27 | C |
| 2 | C | 15 | C | 28 | D |
| 3 | C | 16 | C | 29 | *open* |
| 4 | A | 17 | C | 30 | C |
| 5 | A | 18 | *priority open* | 31 | C |
| 6 | D | 19 | C | 32 | A |
| 7 | C | 20 | B | 33 | A |
| 8 | D | 21 | C | 34 | A |
| 9 | A | 22 | C | 35 | C |
| 10 | C | 23 | C | 36 | C |
| 11 | B | 24 | B | 37 | *open-ended* |
| 12 | B | 25 | C | | |
| 13 | B | 26 | A | | |

## 1.2 How each answer lands on the architecture

**Q7=C is the single most consequential answer.** It converts the project from "make search better" into "build three master directories and one new entity". It is the correct answer for a platform whose users are students and professionals — but it means the plan must be honest about sequencing, and it makes the ingestion work (§4.8) the critical path rather than the engine.

**Q26=A + Q30=C together are the engine decision.** A dev team running the infrastructure, on an open-source codebase, is exactly the situation where a JVM search cluster becomes a liability. Apache-2.0 OpenSearch is licence-clean and technically superior for Tamil, but it needs a shard/replica/heap/JVM discipline that a small team has to own. **Meilisearch is one binary, memory-mapped, and MIT.** If you later add a dedicated DevOps team (Q26=B), the engine choice can be revisited and the `SearchEngine` interface in §5.3 keeps that door open.

**Q34=A is stricter than it looks.** "Removal must be part of the deletion workflow" means account erasure cannot be reported as successful until the search index confirms removal. §2.6 designs that as a blocking confirmation with a timeout and a reconciliation fallback — so a search outage cannot permanently block account deletion, but it also cannot silently leave a deleted person's documents searchable.

---

# 2. Database ownership and data synchronisation

## 2.1 The ownership rules

**Rule 1 — PostgreSQL is the source of truth for every searchable entity.** The engine holds a derived projection and is rebuildable from PostgreSQL alone. **[R]**

**Rule 2 — PostgreSQL is the authorisation layer.** Every rule that decides *whether a result may be shown* is evaluated against PostgreSQL, on every response. The engine never holds a permission. **[R]**

**Rule 3 — one canonical table per concept.** Every free-text duplicate gets resolved to a canonical record with an alias table alongside (§4). No concept stays as both a free-text field and a link. **[R]**

**Rule 4 — the outbox is the only sync path.** One durable queue table, written in the same transaction as the source change. No second mechanism. **[R]**

## 2.2 New tables

| Table | Purpose | Key columns |
| --- | --- | --- |
| `locations` | Canonical location hierarchy, country → locality | `id`, `type` (country\|state\|district\|city\|town\|locality), `name`, `name_ta`, `parent_id`, `level`, `code`, `lat`, `lng`, `geom geography(Point,4326)`, `population`, `source`, `source_id`, `slug` |
| `location_aliases` | Alternative spellings | `location_id`, `alias`, `alias_type` (short\|alternate\|vernacular\|transliteration\|old_name\|english), `is_primary` |
| `institution_types` | Controlled vocabulary (replaces free-form `institutions.type`) | `code`, `label`, `level`, `sort_order` |
| `institution_aliases` | Abbreviations, former names, vernacular, transliteration | `institution_id`, `alias`, `alias_type` (abbreviation\|alternate\|former_name\|short_name\|vernacular\|transliteration\|english) |
| `skills` | Canonical skill master (from `skillCatalog.ts`) | `id`, `name`, `slug`, `domain`, `parent_id` |
| `skill_aliases` | Skill synonyms | `skill_id`, `alias`, `alias_type` (synonym\|abbreviation\|misspelling) |
| `user_skills` | Person ↔ skill | `user_id`, `skill_id`, `proficiency`, `years`, `is_primary` |
| `post_skills` | Post ↔ skill | `post_id`, `skill_id` |
| `organization_aliases` | Trading names | `organization_id`, `alias`, `alias_type` |
| `peer_reviews` | **New entity (Q11=B)** | `id`, `subject_type` (user\|post\|project), `subject_id`, `reviewer_id`, `title`, `body`, `rating` (1–5), `rubric_key`, `is_public`, `published_at`, `deleted_at` |
| `search_index_jobs` | The outbox | `id`, `entity_type`, `entity_id`, `version`, `op` (upsert\|delete), `status`, `retry_count`, `next_attempt_at`, `claimed_at`, `last_error` |
| `search_queries` | Search analytics | see §7.3 |
| `search_queries_daily` | Daily rollup | `date`, `kind`, `query_hash`, `count`, `zero_count`, `clicks`, `sum_latency_ms` |
| `search_synonyms` | Admin-managed synonyms (Q6=D) | `id`, `kind`, `term`, `synonyms[]`, `source` (admin\|suggested), `status`, `approved_by` |

**Every table is additive.** No existing table is dropped. **[R]**

## 2.3 Changed tables and columns

| Table | Change | Driver |
| --- | --- | --- |
| `users` | **`headline` VarChar(160) NULL** | **Q20=B.** The schema comment on `bio` says *"there is deliberately no headline column"* — this **reverses a deliberate decision.** Q20 asks for a headline in search hits, and `bio` is a long "About Me" paragraph that does not belong in a hit. **[R]** |
| `users` | `location_id` → `locations` | Q8=D |
| `users` | `search_version` Int | Out-of-order protection (§2.5) |
| `users` | `visibility_people` → usernames becomes ids | Q12=B needs an indexed id comparison, not a string join. Backfill by resolving each username to a `user_id`. **[R]** |
| `organizations` | `display_name`, `alt_name`, `state`, `district`, `location_id` | Q10=C, Q8=D |
| `institutions` | `name_ta`, `district`, `location_id`, `code`, `type` → FK `institution_types`, `search_version` | Q13=B, Q8=D, Q9-style vocabulary |
| `recognised_institutions` | `name_ta`, `state`, `district`, `location_id`, `code`, `verified`, `status` | Q21=C, Q13=B |
| `user_education` | `institution_id` **populated** | Q22=C |
| `user_employment` | `organization_id` / `institution_id` **populated**, `title` kept | Q23=C |
| `posts` | `location_id`, `search_version` | Q8=D; `version` already exists via trigger |
| `post_type` | stays a string, but a `post_categories` table formalises it | Q7=C needs skills/categories as first-class searchable things |

**Two indexes that are free wins, independent of everything else:** **[R]**

```sql
CREATE INDEX user_education_institution_name_trgm_idx
  ON user_education USING gin (lower(institution_name) gin_trgm_ops);
CREATE INDEX user_employment_organisation_name_trgm_idx
  ON user_employment USING gin (lower(organisation_name) gin_trgm_ops);
```

Both filter columns are searched today with **no trigram index**, so the People tab's "college" and "organisation" filters cannot use an index. This is the one known-unmeasured search path with a known structural defect, and it costs two index builds.

## 2.4 The employment consolidation (Q23=C)

Your answer was "migrate and consolidate them into a single model". Taken literally that would merge three things that are **not the same thing**, so here is the precise reading and the shape. **[R]**

| Today | What it actually is | After consolidation |
| --- | --- | --- |
| `user_employment` (person → org, with dates and title) | **Employment history** | **Becomes the canonical person↔organisation link.** `organization_id` / `institution_id` populated, `title` kept, `is_current` derived from dates. |
| `org_members` (person ↔ org account, role, status, designation) | **Account administration** — who can act *for* the organisation | **Stays separate.** It is not a duplicate of employment; it is a permission list. Merging it would conflate "works at" with "can administer". |
| `org_affiliations` (person listed on an org/institution page, `is_public`, `listable_from`) | **Public listing projection** | **Becomes derived** from the canonical employment link plus visibility flags. It stops being an independent source of truth. |

**Net effect:** two of the three tables stop being sources of truth, and one — `user_employment` — becomes the single canonical person↔organisation relationship that search, the profile panel, the org people tab and the resume export all read from. The local data proves why this matters: one row has `organisation_name = 'Bangalore'` (a city) and one organisation appears under three capitalisations, with **0 of 4** rows linked. **[V]**

**Migration order:** canonicalise `org_members` into employment rows first (it is the cleanest), then `org_affiliations`, then repair the free-text `user_employment` rows — **not the other way round**, because repairing free text against a canonical table that is itself populated from free text is circular.

## 2.5 The synchronisation mechanism

**One outbox, one worker, one contract.** **[R]**

```
  API write ──► PostgreSQL transaction commits:
                   (a) the entity row, and
                   (b) a search_index_jobs row
                   (entity_type, entity_id, version, op='upsert')
                ──► either both commit, or neither does.

  Indexer worker (in-process setInterval, exactly like mail-worker /
  org-fanout-worker; its own container at 1M+ users):
      claim   UPDATE ... SET claimed_at = now()
               WHERE id IN (SELECT id FROM search_index_jobs
                             WHERE status='pending' AND next_attempt_at <= now()
                             ORDER BY next_attempt_at
                             FOR UPDATE SKIP LOCKED LIMIT 500)
      apply   upsert or delete the document in Meilisearch
      settle  mark done, OR retry_count++ with next_attempt_at backoff,
              OR mark failed (dead letter) after N attempts
```

**Out-of-order protection.** Each indexed entity carries a `search_version` (a new counter; `posts.version` already exists via a DB trigger). The job row carries the version it was created for. **A worker discards a job whose version is older than the entity's current version.** This makes out-of-order delivery harmless — the most common cause of a permanently stale index.

**Duplicate-event prevention.** Unique `(entity_type, entity_id, version)` on the job row. The engine's upsert is idempotent by document id, so a replay is harmless. This mirrors `org_fanout_jobs`' unique `event_id` and `alert_matches`' unique `(rule_id, post_id)`. **[V]**

**Full rebuild.** A batched, resumable script streams from PostgreSQL into a **new** index, then swaps (`swapIndexes`). The live index is never empty. **The same script is the disaster-recovery procedure for the index** (§7.2).

**Reconciliation.** Nightly, per entity type: compare the PostgreSQL row count against the engine's document count, and hash a sample of rows on both sides. A count mismatch catches gross failures; the hash catches silent staleness.

**Why not change streams.** MongoDB change streams require a replica set and MongoDB holds only notifications. Postgres logical replication + Debezium needs a broker and a connector — a new dependency and a new failure mode — to do what the outbox already does, durably and transactionally. **[R]**

## 2.6 Account deletion and the search index (Q34=A)

Your answer — *removal must be part of the deletion workflow* — is the strict one. The design: **[R]**

1. `account-deletion.service.ts` completes its existing work (deleting rows across ~10 tables and `del`-ing the Redis notification keys).
2. It then enqueues **one** job of type `account_erased` for the user.
3. The **indexer** expands that job into every document type the user owns: the profile, their posts, their comments, their education and employment rows, their peer reviews, and their skills.
4. The **deletion workflow waits** for the indexer to confirm removal, with a bounded timeout. On timeout it records a failure and raises an operational alert — **it does not report the account as fully erased while documents remain searchable.**
5. The nightly reconciliation verifies that **no document for an erased user remains.** This is the backstop for the timeout case.

**One job, expanded by the indexer — not a table-by-table enumeration in the account service.** The account service should not need editing every time a new searchable entity is added; that is exactly how a document type gets missed. **[R]**

**A note on the shape of the risk:** the API's per-result re-check (§5.3) means a stale index can only *over-include*. A deleted person's stale document could be returned by the engine — but the deletion also removed the PostgreSQL row, so the API's re-check finds no row and drops the candidate. **The design degrades safely.** The workflow confirmation in step 4 exists so the *operational* state is honest, not because the privacy boundary depends on it.

---

# 3. Search engine selection

## 3.1 The decision

**Meilisearch (Community Edition, MIT).** Self-hosted, one binary, memory-mapped disk, no JVM, no external dependency. **[R]**

| Criterion | Weight | Why Meilisearch wins |
| --- | --- | --- |
| **Licence permissiveness (Q30=C)** | **Critical** | MIT — no copyleft on I2HUB's code, no source-disclosure obligation for an open-source product. Rules out Typesense (GPL-3 server) and MongoDB-native search (SSPL, not OSI-approved). |
| **Operational weight (Q26=A)** | **Critical** | One binary, no JVM, no shard/heap tuning, memory-mapped so it degrades in latency instead of failing to start. A dev team can own this. |
| **Multilingual (Q13=B)** | High | `localizedAttributes` accepts `ta` (Tamil) as a locale, with the full Indic set (`hi`, `ml`, `kn`, `te`, `mr`, `gu`, `pa`, `bn`, `or`, …). Automatic language detection. |
| **Typo tolerance (Q6=D)** | High | On by default, one typo from 5 characters, two from 9 — tunable per index and per field. |
| **Ranking (Q17, Q18)** | High | An ordered ranking-rule list: `words → typo → proximity → attribute → sort`. Field weighting is native, which is what "current role outranks body" needs. |
| **Facets and sorting (Q19=C)** | High | Filterable attributes, facet counts and query-time sorting are native. |
| **Geo (Q8=D)** | Medium | `_geo` radius and bounding box. **PostGIS remains authoritative** for the hierarchy and containment; the engine's geo is a fast pre-filter. |
| **Synonyms (Q6=D)** | High | Per-index synonyms, which is where the alias tables land. |
| **Memory-mapped vs RAM-only** | High | Typesense is RAM-only. The dev machine has ~7.7 GB total with <2 GB free. |
| **Sharding** | **Weakness** | CE has **no sharding** — EE (BUSL-1.1) does. At 10M users this must be revisited. §7.4 |

## 3.2 The Tamil finding — and why it did not flip the decision

This was the one factor that could have changed the recommendation, so it is worth stating precisely. **[V]**

**Meilisearch's Charabia has no dedicated Tamil pipeline.** Its documented supported languages are: Latin, German, Swedish, Greek, Cyrillic/Georgian, Armenian, Arabic, Persian, Hebrew, Turkish, Chinese, Japanese, Korean, Thai, Khmer. **Tamil is not among them.** Meilisearch's own words: *"Languages not listed above still work with Meilisearch. Any language that uses whitespace to separate words benefits from the default Latin pipeline. Results may be less relevant for unlisted languages that do not use spaces between words."*

**Lucene does have a dedicated Tamil analyzer.** `org.apache.lucene.analysis.ta.TamilAnalyzer` (since Lucene 9.0) = StandardTokenizer + LowerCaseFilter + DecimalDigitFilter + **IndicNormalizationFilter** + SnowballFilter (Tamil stemmer) + a Tamil stopword list from TamilNLP (Apache-2.0). OpenSearch ships the full Lucene analysis stack, so it has this out of the box. MongoDB Search exposes `lucene.hindi` and `lucene.bengali` but **not** `lucene.tamil` in its published analyser catalogue.

**What actually follows for I2HUB:**

| Question | Answer |
| --- | --- |
| Does Meilisearch **accept** Tamil? | **Yes.** `ta` and `tam` are both valid `localizedAttributes` locales, and the locale enum covers the full Indic set. So `name_ta` can be given the Tamil locale explicitly. |
| Does Tamil **match** in Meilisearch? | **Yes, on base forms.** Tamil uses spaces between words, so the default pipeline applies, and its "nonspacing-marks removal" strips the combining vowel signs (Unicode category Mn) from both the query and the document, so base forms match each other. |
| Does Meilisearch **stem** Tamil? | **No.** There is no Tamil stemmer and no Tamil stopword list. Inflected forms will not collapse onto a common stem. |
| Is that survivable? | **For locations and institutions — yes.** Those are proper nouns, which inflect little. **For Tamil prose (post bodies, bios) — weaker.** |
| What is the mitigation? | **Q15=C already mandates it.** Transliteration is stored as a first-class alias for locations and institutions, so every one of them has a fully-Latin, fully-searchable form. "Coimbatore" and "கோயம்புத்தூர்" both reach the same record through the alias. |
| Does OpenSearch do better? | **Yes, materially** — a real Tamil stemmer and stopword list. But it costs a JVM cluster on a team of one (Q26=A). |

**Therefore: Meilisearch, with a validation gate.** **[R]**

**The gate, in Phase 1, before anything else is committed:** build a Tamil corpus of ~200 real location and institution names in both scripts, plus ~50 typed queries with realistic typos and inflections, and measure match and ranking quality against them. **If Tamil quality is unacceptable, the engine decision is revisited and OpenSearch becomes the answer** — the `SearchEngine` interface (§5.3) means the engine is swappable behind it. This gate costs days and removes the largest remaining uncertainty in the plan.

**Two Meilisearch features that will help, to verify during Phase 1:** `localizedAttributes` (per-attribute locale, so `name_ta` and `*_ta` get Tamil handling while `name` stays Latin), and `stopWords` (a Tamil stopword list can be loaded per index even without a dedicated stemmer).

## 3.3 The licence position, given Q30=C and Q31=C

**I2HUB is an open-source product, and hosting to third parties is possible in the future.** **[V]**

| Product | Licence | Verdict for I2HUB |
| --- | --- | --- |
| **Meilisearch CE** | **MIT** | **Chosen.** No obligation on I2HUB's code, no source disclosure, compatible with an open-source codebase and with hosting it to others. |
| Meilisearch EE | BUSL-1.1 | Not needed until sharding (§7.4). Reassess at 10M users. |
| OpenSearch | Apache-2.0 | Licence-clean. Rejected on **operational weight** for Q26=A, not on licence. |
| Typesense | GPL-3 (server) | **Rejected.** A GPL server in an open-source product I2HUB might redistribute is a poor fit; and RAM-only. |
| Elasticsearch | AGPLv3 / SSPL / ELv2 | **Rejected permanently.** AGPL network-use disclosure and ELv2's hosted-service prohibition are incompatible with Q30=C and Q31=C. |
| MongoDB CE | SSPL v1 | **Rejected for search.** SSPL is not OSI-approved; §13's copyleft bites if I2HUB offers MongoDB as a service. Also needs MongoDB 8.2+ and a `mongot` sidecar, and MongoDB does not hold the searchable data. |
| Postgres / PostGIS / pg_trgm | PostgreSQL Licence + LGPL-2.1 | Clean. |

## 3.4 Why the other options lost, restated against your answers

**Not Postgres-only.** No typo tolerance (Q6=D needs it), no synonyms (Q15 needs transliteration aliases), no field weighting (Q18 needs text relevance to outrank social signals), no autocomplete (Q5=A needs the typeahead and the results page to match). These are product requirements, not performance problems.

**Not OpenSearch.** Technically the best answer for Tamil (§3.2) and licence-clean. **Rejected on Q26=A.** A JVM cluster needs shard sizing, heap tuning, replica management and a rolling-restart discipline — a substantial operational burden for a team of one that also owns the API, the database and the deploy pipeline. **This is a reversible decision**: the `SearchEngine` interface keeps the door open, and if Q26 moves to B (a dedicated DevOps team), OpenSearch becomes attractive again.

**Not Typesense.** GPL-3 server + RAM-only + no sharding + per-field locale config with no auto-detection. Against Q30=C and Q31=C and a <8 GB dev box, it fails on three counts. **Its container in `docker-compose.yml` is a stale declaration, not an argument.**

**Not MongoDB-native search.** Now genuinely capable (GA 30 June 2026, Lucene-based, free under SSPL for Community Edition) — but it needs MongoDB 8.2+ and a `mongot` sidecar, and MongoDB holds **only notifications**. It would mean indexing the wrong database. **Revisit if messaging moves into MongoDB and becomes a large share of searchable content** (Q35 is explicitly undecided).

**Not Solr.** Apache-2.0 and capable, but a JVM platform with SolrCloud — a larger operational surface than the entire current I2HUB infrastructure.

## 3.5 The index structure — six indexes, one pattern

**One index per entity type, one document builder per index, one shared pipeline.** **[R]**

This structure is what makes Q37 ("other planned modules") cheap: **a future module is one table + one document builder + one index.** The engine, the API shape, the outbox, the worker, the reconciliation and the analytics all carry over unchanged.

| Index | Document | Searchable (priority order) | Filterable | Sortable | Facets |
| --- | --- | --- | --- | --- | --- |
| `people` | one per searchable individual | `full_name` › `username` › `headline` › `current_role.title` › `current_role.org` › `skills[]` › `institutions[]` › `locations[]` | `location_id`, `institution_ids[]`, `organization_ids[]`, `skill_ids[]`, `visibility`, `account_state`, `connection_degree` | `full_name`, `connection_degree`, `last_active_at` | state, city, institution type, skill domain |
| `institutions` | one per canonical institution | `name` › `aliases[]` › `name_ta` › `city` › `state` › `type` › `mission` › `about` › `offerings` | `type`, `location_id`, `state`, `district`, `verified`, `source` | `name`, `established_year`, `relevance` | type, state, district, verified |
| `organizations` | one per approved organisation | `legal_name` › `display_name` › `alt_name` › `aliases[]` › `city` › `state` › `tagline` › `about` › `mission` | `org_type`, `location_id`, `state`, `verified`, `status` | `name`, `followers`, `relevance` | org_type, state, verified |
| `posts` | one per published post | `title` (high) › `body` (low) › `author_name` › `org_name` › `skills[]` | `post_type`, `location_id`, `author_id`, `account_id`, `skill_ids[]`, `published_at` range | `published_at`, `relevance`, `likes` | post_type, skill, location, date |
| `locations` | one per place | `name` › `aliases[]` › `name_ta` › `type` › `parent_name` | `type`, `parent_id`, `state`, `district` | `name`, `population`, `relevance` | type, state, hierarchy |
| `skills` | one per skill | `name` › `aliases[]` › `domain` | `domain`, `parent_id` | `name`, `usage_count`, `relevance` | domain |

**`peer_reviews` is deliberately absent.** Q11=B defines peer reviews as a **separate entity with ratings and subjects**, but Q7=C's release-1 list does not include them. **The entity is built in Phase 4; its search index comes later.** **[R]**

**Two rules that make this safe:** **[R]**

1. **Every index carries the same `doc_id` shape** (`<entity_type>_<uuid>`), so a document can be routed to the right index without a lookup.
2. **Every index carries `search_version`**, so a stale document can be identified and replaced.

## 3.6 A note on where messages should live (Q35=C)

Messaging's architecture is undecided. **Recommendation: PostgreSQL.** **[R]**

- The outbox pattern in §2.5 needs a **transactional source**. A PostgreSQL row plus a job row commit together. In MongoDB this requires a transaction across two collections or a change-stream relay — both more moving parts.
- Q30=C (open-source product) means keeping searchable content out of the SSPL-licensed database is the safer default.
- I2HUB's existing content — posts, comments, organisations, institutions — is all relational, and a search index over two sources doubles the sync paths for no benefit.

**And if messaging is later searched:** it is **one more index** (`messages`), scoped to the owner, with a `SearchEngine` implementation that filters by `conversation_participants`. The architecture already accommodates it — §3.5.

---

# 4. Canonical institution and location directories

**This is the critical path of the whole programme.** **[R]**

## 4.1 `locations`

```sql
CREATE TABLE locations (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type        varchar(20) NOT NULL,   -- country | state | district | city | town | locality
  name        varchar(150) NOT NULL,
  name_ta     varchar(150),
  parent_id   uuid REFERENCES locations(id),
  level       smallint NOT NULL,       -- 1 country .. 6 locality
  code        varchar(20),             -- LGD code, pincode, OSM admin_level
  lat         double precision,
  lng         double precision,
  geom        geography(Point, 4326),
  population  bigint,
  source      varchar(40),             -- lgd | pincode | osm | user_submitted
  source_id   varchar(80),
  slug        varchar(160) UNIQUE,
  created_at  timestamptz NOT NULL DEFAULT now()
);
```

**Indexes:** GiST on `geom`; btree on `parent_id`; btree on `type`; unique on `(type, lower(name), parent_id)`; GIN trigram on `lower(name)` as a fallback; btree on `source, source_id` for idempotent re-ingestion. **[R]**

**`type` + `parent_id` gives the hierarchy without a closure table.** "All districts in Tamil Nadu" is one indexed join. The `ltree` extension is a reasonable upgrade if deep locality hierarchies turn out to be needed — but it is not needed for six levels, and it adds an extension dependency. **[R]**

## 4.2 `location_aliases` — and the Tamil and transliteration design

This is where Q13=B, Q14=A and Q15=C land. **[R]**

```sql
CREATE TABLE location_aliases (
  location_id uuid NOT NULL REFERENCES locations(id) ON DELETE CASCADE,
  alias       varchar(200) NOT NULL,
  alias_type  varchar(20) NOT NULL,   -- short | alternate | vernacular | transliteration | old_name | english
  is_primary  boolean NOT NULL DEFAULT false,
  PRIMARY KEY (location_id, lower(alias))
);
```

| Alias type | Example | Source |
| --- | --- | --- |
| `alternate` | `Trichy`, `Tiruchirappalli` | OSM `alt_name`, UDISE+/AISHE names, existing `places.ts` |
| `vernacular` | `திருச்சிராப்பள்ளி` | OSM `name:ta`, **curated** (Q13/B: no government dataset publishes these) |
| `transliteration` | `Trichy` → `திருச்சிராப்பள்ளி` (the Latin form of the Tamil name) | **Generated** — the ISO 15919 / transliteration form of the vernacular name |
| `short` | `Trichy` | The existing `places.ts` alias lists |
| `old_name` | `Madras` → `Chennai` | OSM `old_name` |
| `english` | the English name of a place whose primary name is vernacular | OSM `name:en` |

**The critical design point:** a location has **one row in `locations`** (its canonical record) and **N alias rows**. The Tamil name and the English name are **the same location**. That is what makes Q15=C work: typing "Coimbatore" hits the `english` alias; typing "கோயம்புத்தூர்" hits the `vernacular` alias; both resolve to one record. **[R]**

**The existing `src/alerts/places.ts` is migrated, not discarded.** Its 36 states, 262 city names + aliases and 63 coordinates map directly into `locations` and `location_aliases` in a one-off script. After that, `resolvePlace()` reads from the database and the TypeScript literal is deleted. **This permanently removes the hard-coded list.** **[R]**

## 4.3 `institutions`

`institutions` already exists and already has the right primary key, `slug`, `status`, `city` and `state`. It gains: **[R]**

- `name_ta` — the Tamil name.
- `district`, `location_id` — the full hierarchy.
- `code` — the AISHE code (HEIs) or UDISE+ code (schools), so the government source is traceable.
- `type` → FK to `institution_types` — replacing a free-form `VarChar(30)` with no CHECK constraint.
- `state` is already there; `recognised_institutions` gains it too, plus `verified`, `status`, `name_ta`, `code` and `location_id`.

**`recognised_institutions` is the master. `institutions` is a claimed page.** The claim flow already exists (`claimed_institution_id` UNIQUE ↔ `institutions.recognised_id`) and already models Q21=C: the government dataset creates the canonical record; an organisation or a user can *claim* it, and I2HUB-managed corrections and additions live on top. **[R]**

## 4.4 `institution_aliases` — the highest-value table in the project

```sql
CREATE TABLE institution_aliases (
  institution_id uuid NOT NULL REFERENCES institutions(institution_id) ON DELETE CASCADE,
  alias          varchar(200) NOT NULL,
  alias_type     varchar(20) NOT NULL,  -- abbreviation | alternate | former_name | short_name | vernacular | transliteration | english
  is_primary     boolean NOT NULL DEFAULT false,
  PRIMARY KEY (institution_id, lower(alias))
);
```

**Where the aliases come from, in descending order of value:** **[R]**

1. **The free text already in `user_education.institution_name`.** This is I2HUB's own data and it is the best alias source it owns — it contains what people *actually type*: `NIT Trichy`, `Bishop Heber College`, `BHC`. **The distinct-value distribution of this column should be measured before the schema is finalised** — it is cheap and it directly sizes the alias set.
2. **The abbreviation pattern in the government datasets themselves** — UDISE+ and AISHE both carry school/institution names that differ from what people type.
3. **OSM `short_name`, `alt_name`, `old_name`, `name:ta` tags.**
4. **Curated Tamil and transliteration forms** (Q13=B, Q15=C).

**The payoff:** "NIT Trichy" and "National Institute of Technology Tiruchirappalli" become the same record. Today they are not, and no amount of search-engine capability fixes that — the data has to be canonical first.

## 4.5 `skills`

`skillCatalog.ts` already has the structure a skills table needs: **domains, skills and aliases**. The migration is mechanical: **[R]**

```sql
CREATE TABLE skills (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name      varchar(80) NOT NULL UNIQUE,
  slug      varchar(80) NOT NULL UNIQUE,
  domain    varchar(60) NOT NULL,
  parent_id uuid REFERENCES skills(id)
);
CREATE TABLE skill_aliases (
  skill_id  uuid NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  alias     varchar(80) NOT NULL,
  alias_type varchar(20) NOT NULL DEFAULT 'synonym',
  PRIMARY KEY (skill_id, lower(alias))
);
```

`users.skills` (a `varchar[]`) is migrated into `user_skills`, **keeping the free-text string on the row so nothing a person typed is lost** — the join gives canonicality, the array keeps the original wording. The array is dropped in a later migration once the join is proven. **[R]**

## 4.6 `organization_aliases`

Q10=C says support both, so: `organizations.legal_name` (the legal name, unchanged), `organizations.display_name` (the name shown in the UI), `organizations.alt_name` (a short trading name), and `organization_aliases` for everything else. All four are indexed; the search document carries all four. **[R]**

## 4.7 `peer_reviews` — the new entity (Q11=B)

```sql
CREATE TABLE peer_reviews (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_type varchar(20) NOT NULL,   -- user | post | project
  subject_id   uuid NOT NULL,
  reviewer_id  uuid NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  title        varchar(200) NOT NULL,
  body         text,
  rating       smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  rubric_key   varchar(60),
  is_public    boolean NOT NULL DEFAULT true,
  published_at timestamptz NOT NULL DEFAULT now(),
  deleted_at   timestamptz
);
```

**`post_comments` stays as it is** — a comment on a post is not a review of a person, and merging them would lose the post's comment thread. **[R]**

**Visibility:** a peer review is visible to the subject and, if `is_public`, to everyone permitted to see the subject's profile. A reviewer's identity is hidden from the subject until the review is published — the same pattern as a connection request. **[R]**

**Search for peer reviews is not in release 1** (Q7=C), but the entity is built now so that later search work is a document builder, not a migration.

## 4.8 Ingestion

| Source | Target | Licence (per your answers) | Method |
| --- | --- | --- | --- |
| **All India Pincode Directory** | `locations` (city/town level), `location_aliases` | OGD — attribution | CSV + OGD API, **monthly**. 155,570 rows. **The backbone**: carries district + state for every postal area. |
| **LGD (Local Government Directory)** | `locations` (district/village level) | OGD | CSV. **The authoritative district hierarchy.** |
| **UDISE+** | `institutions` (schools), `institution_aliases` | OGD — attribution | CSV, **annual**. 1,471,473 schools. |
| **AISHE** | `institutions` (HEIs), `institution_aliases` | **Q33=A: yes, after licence verification.** The directory publishes no explicit machine-readable licence, so **verification is a gate before the first import.** | Annual survey report. |
| **OSM** | `locations` (geometry, locality tier), `institution_aliases` | **Q32=A: yes, subject to ODbL** | `india-latest.osm.pbf` (1.6 GB) or targeted Overpass queries per state. **OSM-derived geometry goes in a separate schema** (`osm_import`) so the ODbL share-alike obligation stays contained. |

**The ingestion pipeline is the same shape for every source:** **[R]**

```
  raw extract  →  normalise (names, aliases, transliterations, codes)
               →  stage in import tables (never straight into the live tables)
               →  match to the canonical record by (normalised_name, code, domain, city, state)
               →  confidence score
                  ≥ high threshold  → auto-link, and record the decision
                  between          → review queue (an admin task)
                  < low threshold  → new canonical record, source='import'
               →  emit search_index_jobs for everything touched
               →  a reconciliation report: created / linked / ambiguous / rejected
```

**Every import is re-runnable and idempotent** — `source` + `source_id` is the idempotency key. **Every import runs in dry-run first** and produces the report before it writes.

## 4.9 Linking the free text (Q22=C)

**Auto-link high confidence, review the rest.** The confidence score combines: **[R]**

| Signal | Weight |
| --- | --- |
| Exact normalised-name match | Decisive |
| Match on an external code (AISHE / UDISE+) | Decisive |
| Match on domain | Strong |
| Match on (name + city + state) | Moderate |
| Fuzzy name match within the same city/state | Weak — below the auto-link threshold by default |
| Fuzzy name match with no location agreement | Rejected — sent to review |

**The auto-link threshold is the most consequential number in the ingestion work.** Too low and wrong links are visible and embarrassing; too high and the directory stays empty. **Recommendation: start conservative, measure the auto-link precision on the dry run against a hand-checked sample, and tune.** **[R]**

## 4.10 Directory ownership (Q21=C)

**Hybrid, with a clear precedence:** **[R]**

| Case | Rule |
| --- | --- |
| A government record and an I2HUB record disagree on a name | **I2HUB's name wins for display**, the government record's name is kept as an alias, and both are recorded. |
| A government record is superseded (a college is renamed) | The old name becomes a `former_name` alias; the canonical record is updated in place, not re-created. |
| I2HUB adds an institution the government datasets do not have | It is created with `source='user_submitted'` and `status='pending_review'`; a human approves it, and it then becomes canonical. |
| Two government sources disagree (a school in both UDISE+ and AISHE) | The more specific source wins (AISHE for HEIs, UDISE+ for schools), and the other's identifier is kept as an external id. |

**This requires the canonical record to carry its external identifiers separately** — a `source_id` per source, not one field. `recognised_institutions.source` exists; the design adds `source_refs` (institution_id, source, source_id) so one canonical record can carry a UDISE+ code *and* an AISHE code. **[R]**

---

# 5. Unified search API

## 5.1 The endpoint surface

**Q3=C: the existing endpoints keep their exact contract.** `GET /api/search` and `GET /api/search/suggest` keep their response shapes, their field names, their cursor format and their limits. **The existing frontend does not change.** New capability arrives on new endpoints. **[R]**

| Endpoint | Purpose | Status |
| --- | --- | --- |
| `GET /api/search?q=&kind=&school=&org=&city=&cursor=&limit=` | The existing results endpoint | **Preserved byte-for-byte** (Q3=C) |
| `GET /api/search/suggest?q=` | The existing typeahead | **Preserved** (Q3=C) |
| `GET /api/search/unified?q=&filters=&sort=&cursor=&limit=` | **Grouped global results across all six categories** (Q2=C, Q7=C) | New |
| `GET /api/search/suggest/v2?q=&filters=` | **Typeahead with the same categories and filters as the results page** (Q5=A) | New |
| `GET /api/search/institutions?q=&type=&state=&district=&verified=` | Institution search with facets (Q7=C) | New |
| `GET /api/search/organizations?q=&type=&state=&verified=` | Organisation search with facets (Q19=C) | New |
| `GET /api/search/locations?q=&type=&parent=` | Location search with hierarchy (Q8=D) | New |
| `GET /api/search/skills?q=&domain=` | Skill search (Q9=A) | New |
| `GET /api/locations/near?lat=&lng=&radiusKm=&type=` | **Radius search** (Q8=D) — PostGIS `ST_DWithin` | New |
| `GET /api/search/spellcheck?q=` | **"Did you mean" candidates** (Q6=D) | New |
| `GET /api/search/synonyms` (admin) | **Admin-managed synonyms** (Q6=D) | New |
| `GET /api/search/synonyms/suggestions` (admin) | User-submitted synonym suggestions (Q6=D) | New |

**Q4=A is respected everywhere: 15 default, 30 maximum, keyset-paged.**

## 5.2 Anonymous search (Q1=C) — a proposed definition

"C. Limited anonymous search" needs a definition to be buildable. **[P]**

**Proposed:** anonymous visitors may search **public, approved, non-personalised** content only.

| | Logged in | Anonymous |
| --- | --- | --- |
| People with `visibility='public'` | Yes | Yes |
| People with `visibility='custom'` (Q12=B) | Yes, if permitted | **No** |
| Approved organisations and institutions | Yes | Yes |
| Published posts | Yes | Yes |
| Locations and skills | Yes | Yes |
| Connection-degree boosts, shared-org boosts | Yes | **No** — nothing to personalise against |
| Rate limit | 120/min per person | **20/min per IP**, plus a global IP-reputation layer |
| Result count | `hasMore` | `hasMore` — **never a total** (the count-leak, §6.6) |

**Anonymous search uses a separate, smaller result set and a separate rate-limit bucket** — the same Redis mechanism, a different key and limit. **It is a separate code path in the controller, not a flag on the authenticated path**, so the anonymous path can never accidentally inherit a personalisation signal. **[R]**

## 5.3 The request pipeline

Every search endpoint runs the same five steps: **[R]**

```
1. VALIDATE      class-validator DTO. Normalise the query (trim, collapse
                 whitespace, lower-case). Enforce min/max length per kind.
                 Rate-limit (authenticated bucket or anonymous IP bucket).

2. CANDIDATE     Meilisearch multi-search across the relevant indexes.
                 Returns document ids + scores + matched-terms. The engine
                 is a CANDIDATE GENERATOR. It never returns a result.

3. AUTHORISE     Re-check EVERY rule against PostgreSQL, per candidate:
                   • users: visibility (public | custom-permitted),
                     account_state='active', deleted_at IS NULL,
                     allow_alert_matching, not self, not blocked either way
                   • posts: status='published', deleted_at IS NULL,
                     author not blocked either way
                   • orgs/institutions: status='approved', slug IS NOT NULL
                   • the viewer must be permitted to see the entity
                 Candidates that fail are DROPPED, not filtered later.

4. RE-SCORE      Apply the I2HUB signals the engine cannot know (§6).

5. RESPOND       Per-kind sort with a STABLE total order, truncate to the
                 page size, shape the payload per kind, attach the cursor.
```

**Step 3 is the whole privacy model.** It is never delegated to the engine, and the engine is never given an authorisation filter to enforce. The reason is stated in §6.6.

**The `SearchEngine` interface** that makes the engine swappable: **[R]**

```ts
interface SearchEngine {
  search(index: string, query: SearchQuery): Promise<SearchCandidates>;
  multiSearch(queries: SearchQuery[]): Promise<SearchCandidates[]>;
  upsert(index: string, doc: SearchDocument): Promise<void>;
  delete(index: string, id: string): Promise<void>;
  spellCheck(index: string, q: string): Promise<string[]>;
}
```

The existing `SearchService` is the seam; `PostgresSearchEngine` (today's SQL) and `MeilisearchEngine` are two implementations, selected by a feature flag per request. **Nothing above this line knows which engine is running.** **[R]**

## 5.4 What a hit contains (Q20=B)

**Name, headline, current role and organisation — and nothing else.** **[R]**

| Kind | Payload |
| --- | --- |
| People | `id`, `fullName`, `username`, `avatarUrl`, `headline`, `currentRole {title, organisation}`, `location`, `personas` |
| Organisations | `id`, `kind`, `name` (display name), `legalName`, `slug`, `logoUrl`, `city`, `state`, `orgType`, `verified` |
| Institutions | `id`, `name`, `slug`, `logoUrl`, `city`, `state`, `type`, `verified` |
| Posts | `id`, `postType`, `title`, `excerpt`, `publishedAt`, `author {displayName, avatarUrl}` |
| Locations | `id`, `name`, `type`, `parentChain[]`, `lat`, `lng` |
| Skills | `id`, `name`, `domain`, `usageCount` |

**Note what is deliberately absent from the people hit: skills, institution and location as fields.** Q20=B names name, headline, current role and organisation. Skills and institutions remain **filterable and facetable** (Q7=C requires skills as a searchable category) — they just are not payload. **[R]**

**`headline` requires the new column** (§2.3). Until Phase 4 lands, the field is `null` and the hit simply omits it. The existing `GET /api/search` response is unaffected.

## 5.5 Spelling correction (Q6=D)

All three mechanisms, at three different levels: **[R]**

| Mechanism | Where | How |
| --- | --- | --- |
| **Automatic correction** | The engine | Typo tolerance on by default (one typo ≥5 chars, two ≥9), tunable per index and per field. `disableOnWords` pins short abbreviations like "NIT" so they do not fuzz into nonsense. |
| **"Did you mean" suggestions** | A new endpoint | On a zero-result or weak-result query, run a looser pass (`matchingStrategy: 'last'`, a raised `rankingScoreThreshold`, `disableOnAttributes` relaxed) and offer the top alternatives as **user-selectable** suggestions. Never applied silently — the user picks. |
| **Admin-managed synonyms** | `search_synonyms` | Per-index synonyms loaded from `location_aliases`, `institution_aliases`, `skill_aliases` and the admin table. Admin-curated synonyms are authoritative; user-submitted ones go to a review queue. |

**Precedence:** an explicit admin synonym beats a user-submitted one beats an automatic correction. **And an admin synonym always wins over typo tolerance** — so "NIT" can be pinned to "National Institute of Technology" rather than fuzzed. **[R]**

---

# 6. Ranking and privacy

## 6.1 The two-layer model

**Layer 1 — the engine** scores lexically: `words → typo → proximity → attribute → sort`. `attribute` is where field weighting lives, which is how "current role outranks bio" is expressed. **[R]**

**Layer 2 — the API** re-scores with the signals the engine cannot know, because the engine does not know who the viewer is: **[R]**

| Signal | Source | Applied to |
| --- | --- | --- |
| Connection degree (1st > 2nd > 3rd) | `user_connections` | People |
| Same institution | canonical education link | People |
| Same organisation | canonical employment link | People |
| Verified profile / organisation / institution | `verification_badge`, `verified` | All |
| Recently active | `last_active_at` | People |
| Profile completeness | computed | People |
| Popularity / follower count | `account_stats.followers` | Organisations, institutions |
| Recency | `published_at` | Posts (in relevance mode, as a mild tiebreaker) |

**Layer 2 never promotes a candidate past a materially better Layer-1 match.** It reorders within a relevance band. A weak lexical match with 50 mutual connections does not outrank an exact name match with none. **[R]**

## 6.2 Posts (Q17=C)

**Two sort modes, both first-class:** **[R]**

| Mode | Behaviour |
| --- | --- |
| **Most relevant** (default in the new `/api/search/unified`) | Engine relevance, with recency as a mild tiebreaker. Body text matched at low weight; title at high weight. |
| **Most recent** (default in the existing `/api/search?kind=posts`) | `published_at DESC, id DESC` — **exactly today's behaviour, unchanged.** |

**The existing endpoint keeps recency as its default, so nothing changes for current users.** The new unified endpoint defaults to relevance. Both are one query parameter apart. **[R]**

**Adding the body to the index has a write cost.** A `tsvector` index on 1M+ post bodies is a real per-publish cost. **Recommendation: index the body in Meilisearch (not in Postgres) and measure the publish-path latency before and after.** Meilisearch's index write is asynchronous and off the request path; a Postgres GIN index is not. **[R]**

## 6.3 People (Q18) — proposed signal priority

**All seven signals, in this order:** **[P]**

| # | Signal | Weight | Why here |
| --- | --- | --- | --- |
| 1 | **Text / name relevance** | **Dominant** | It is the query. Nothing else may outrank it. |
| 2 | **Mutual connections** | **Strong** | The single most useful social signal on a professional network. 1st > 2nd > 3rd, decaying. |
| 3 | **Same institution / same organisation** | **Strong** | Decisive for I2HUB's audience — a student looking for people from their college is a core use case. Ties with connection degree when the person is a direct link. |
| 4 | **Verified profile** | Moderate | A trust signal, not a discovery signal. |
| 5 | **Recently active** | Moderate | A stale profile is a dead end. |
| 6 | **Profile completeness** | Weak | A tiebreaker only. Never promotes over relevance. |
| 7 | **Popularity** | Weakest | Tiebreaker only. |

**Implementation:** signals 2–6 are computed in PostgreSQL against the candidate set (the same query the authorisation step already runs) and merged into the final sort. They are **not** indexed as engine filters — a block list and a connection table in a search index are exactly the stale-state traps §6.6 warns about. **[R]**

## 6.4 Organisations and institutions (Q19=C)

**Verified is both a boost and a filter.** **[R]**

| Signal | Effect |
| --- | --- |
| **Verified** | A **moderate ranking boost** (enough to break ties, not enough to promote a weak match) **and** a filterable facet in the UI. |
| **Popularity / member count** | A **weak boost only**, applied after relevance. Never above relevance. |

**Why not above relevance:** a popular organisation with a weak name match must not outrank an exact name match. Popularity is a tiebreaker, not a discovery signal. **[R]**

## 6.5 The visibility model (Q12=B) — and its dependency

**Custom-visibility profiles become visible in search to the people their visibility settings permit.** The permission test, per candidate: **[R]**

```
visible(viewer, target) =
    target.visibility = 'public'
 OR (target.visibility = 'custom' AND (
        viewer.id ∈ target.visibility_people                 -- by user_id, not username
     OR ( 'college' ∈ target.visibility_audience
          AND viewer shares an institution with target )
     OR ( 'school'  ∈ target.visibility_audience
          AND viewer shares an institution with target )
     OR ( 'work'    ∈ target.visibility_audience
          AND viewer shares an organisation with target )
 ))
```

**`visibility_people` must move from usernames to user ids.** Today it stores usernames (`String[]`, ≤25), which means the check is a string comparison inside an array — not indexable and not a foreign key. The migration resolves each username to a `user_id` at write time. **[R]**

**⚠ The dependency, stated plainly: this test requires canonical institution and organisation links.** "Shares an institution" is meaningless while `user_education.institution_id` is 0/4 populated and `user_employment.organization_id` is 0/4 populated. **Q12=B cannot be implemented before Phases 3 and 4 deliver the canonical links.** Planning it earlier than that produces a check that is either always-false or always-true. **[R]**

**The `visibility_audience` values are `college | work | school`.** Note that `college` and `school` both resolve to *institutions* — one canonical table, two audience labels. The audience label is a **preference expressed at the institution level**, which is why the institution directory has to distinguish school from college properly. **`institution_types` must therefore carry a `level` that separates them.** **[R]**

**On immediacy (your open sub-question):** because step 3 of the pipeline re-checks visibility against PostgreSQL on **every** result, a stale index can only over-include — and the API removes the over-inclusion. **Visibility changes therefore take effect immediately in what the user sees**, even though the index converges a minute later. No synchronous engine call on a settings save, no window in which a newly-private person is still visible to somebody who should not see them. **[P]** (This is the reasoning behind the proposed answer in §0.4.)

## 6.6 The privacy invariants

**Five rules that must hold, and how each is enforced and tested.** **[R]**

| # | Invariant | Enforcement | Test |
| --- | --- | --- | --- |
| 1 | **The engine never authorises.** | Step 3 re-checks against Postgres. No authorisation filter is ever pushed into the engine. | A test that populates the engine with a document the API would refuse, and asserts it is not returned. |
| 2 | **A blocked person is never returned, in either direction.** | Re-checked per candidate, not indexed. | A test with both block directions, with the engine stale and with it current. |
| 3 | **No engine-computed total is exposed for the people kind.** | `hasMore` only. | An API-shape test asserting no total is present. |
| 4 | **A deleted person's documents leave the index.** | The `account_erased` job plus the deletion workflow's confirmation (§2.6) plus nightly reconciliation. | A deletion test asserting the engine holds no document for the erased user. |
| 5 | **The engine is unreachable from the internet and never holds a permission.** | No published port; internal network only; a search-only key for any read path; the master key server-side only. | A deployment check asserting no `ports:` mapping on the engine service. |

**Invariant 3 deserves its reason stated:** if the engine returns a total computed over its own index, and blocked people are not removed from that index (they are not — they are re-checked at query time), then **the total leaks the existence of blocked people.** This is a real, specific leak and it is designed out rather than noticed later.

---

# 7. Infrastructure, scaling and monitoring

## 7.1 Production topology (Q25=C)

**Design for production from the beginning.** The staging compose becomes the reference topology, hardened: **[R]**

| Service | Production change |
| --- | --- |
| `postgres` | Streaming replication + a failover mechanism (Patroni or equivalent). Automated base backups + WAL archiving to offsite object storage. |
| `redis` | Persistence enabled (`appendonly`), maxmemory policy set, keyspace notifications off. |
| `mongo` | WiredTiger cache sized as a fraction of the host. Unchanged in role — notifications only. |
| `meilisearch` | **New.** Named volume, `restart: unless-stopped`, health check, **no published port**, master key from the environment. Snapshot capability for convenience (§7.2). |
| `api` | The indexer moves out of the API process at 1M+ users (§7.4). |
| `caddy` | TLS, HTTP/3 **enabled** once UDP 443 is actually published (the current `protocols h1 h2` was a deliberate workaround). |
| `prometheus` / `grafana` / `loki` | **New** (§7.3). |
| Backups | A scheduled container or host-level cron (§7.2). |

**Nothing is published to the internet except Caddy.** The engine, the databases and the monitoring stack are all on `i2hub-net`. **[R]**

**Deployment.** The existing workflow (`workflow_dispatch` → preflight → build → GHCR → SSH → pull → migrate → restart → health) extends to a third image and the new services with no change in shape. **`docs/runbooks/deployment-rollback.md` must be brought out of DRAFT** — Q25=C means the pipeline is a production pipeline now, and its status comment ("cannot run yet", "there is nothing to deploy against yet") is no longer true. **[R]**

## 7.2 Backup and disaster recovery (Q27=C)

**Both: database backups and a rebuildable index, with documented procedures.** **[R]**

| Asset | Backup | Recovery |
| --- | --- | --- |
| **PostgreSQL** | **Authoritative.** Automated base backups + WAL archiving to offsite object storage; daily full, continuous WAL. | PITR to any point in time. **This is the backup that matters — everything else derives from it.** |
| **MongoDB** | `mongodump` on a schedule (notifications only; the ADR's 60-day TTL bounds it). | Restore, then let notifications repopulate. |
| **Meilisearch** | **Snapshots for convenience only.** | **Rebuild from PostgreSQL.** The index is a derived read model; a snapshot is a shortcut, not a backup. |
| **Redis** | Sessions are ephemeral by design; rate-limit counters are disposable. **No backup** — but verify that every key in use is genuinely disposable. | Restart. |
| **The index** | — | `rebuild-index.sh`: stream from PostgreSQL into a new index, swap, verify counts. **The same script is the release-1 load tool and the disaster-recovery procedure.** |

**Documented procedures, as Q27=C requires:** **[R]**

1. `docs/runbooks/backup-restore.md` — how to restore Postgres to a point in time, and how to rebuild the index afterwards.
2. `docs/runbooks/search-index.md` — how to rebuild, how to replay the outbox, how to reconcile, what to do when the engine is down.
3. **A quarterly restore drill.** An untested backup is a hypothesis. The drill: restore Postgres to a scratch instance, rebuild the index from it, verify counts against the reconciliation baseline, and time it. **That time is the real recovery-time objective, and it is the only honest way to state one.**

**The engine being down must degrade, not fail.** The API falls back to the Postgres path (today's SQL), which is slower but correct. This is why the Postgres implementation stays in the codebase permanently, not as a temporary scaffold. **[R]**

## 7.3 Monitoring (Q28=D) — recommended stack

**Recommendation: a self-hosted Prometheus + Grafana + Loki stack, in Docker Compose, on the same `i2hub-net`.** **[R]**

| Component | Purpose |
| --- | --- |
| **Prometheus** | Metrics store + scraper. |
| **Grafana** | Dashboards and alerting. |
| **Loki** | Log aggregation (replaces `docker logs` archaeology). `promtail` ships container logs. |
| `postgres_exporter`, `redis_exporter`, `mongodb_exporter`, `node_exporter` | Standard exporters. |
| `prometheus-client` in the API | The API's own metrics — **including search latency, result counts, zero-result rate, indexing lag.** |

**Why not the existing NestJS Observe:** it is a **hosted collector** requiring an agent and vendor keys. That contradicts "self-hosted monitoring stack" (Q28=D), it is exactly the thing the code comments warn about (the old scaffold shipped placeholder keys and the collector rejected every batch with 401), and it adds a third-party dependency to an open-source product (Q30=C). **Leave Observe disabled; replace it with the Prometheus exporter.** **[R]**

**This also closes the observability gap from the discovery report:** the `prometheus-client` metrics are what make search measurable, which is the precondition for everything in §7.4.

**The alert list, kept deliberately short (Q26=A — a small team must be able to hold this in their head):** **[R]**

| Alert | Condition | Why |
| --- | --- | --- |
| **Dead-letter jobs** | **> 0** | An indexing failure that nobody sees is a permanently stale index. |
| **Indexing lag** | Oldest pending job > 5 min | Users see stale results. |
| **Reconciliation drift** | Postgres count ≠ engine count | A gross indexing failure. |
| **Search p95 latency** | Above budget | The user-visible number. |
| **Zero-result rate** | Spike above baseline | A broken alias set or a bad import. |
| **Engine health** | Probe failing | Degradation, not an outage (the Postgres fallback covers it). |
| **Postgres replication lag** | Above threshold | Failover readiness. |
| **Disk usage** | Above threshold | The volume that grows fastest is the index. |

**Search analytics go in a Postgres table, not in Prometheus** (§7.3 of the discovery report): `search_queries` with HMAC-hashed queries, opt-in raw text, k-anonymity gating, 90-day retention, and a `search_queries_daily` rollup. **Prometheus holds the metrics; Postgres holds the analytics.** **[R]**

## 7.4 The scale envelope (Q29)

**Your figures were not supplied, so this is the proposed approach plus the envelope to design against.** **[P]**

**Proposed approach: instrument first, then size.** The `prometheus-client` metrics land in Phase 1, before the engine's shard/replica configuration is fixed in production. **[R]**

**The envelope.** The only user figures in the repository are the ADR's *"Target: 10 million users. Assume 2M daily active users"* — explicitly *"planning assumptions… not measured"*. Everything below is **derived from those two assumptions**, and is labelled as such. **[V]** for the assumptions, **[A]** for the derivations.

| Quantity | Value | Basis |
| --- | --- | --- |
| Registered users (design target) | **10,000,000** | The ADR's stated target. **[V]** as an assumption |
| Daily active users | **2,000,000** | The ADR's stated assumption. **[V]** as an assumption |
| Peak concurrent users | **~100,000** | **[A]** — 5% of DAU. **Not measured.** |
| Search requests per second | **~350 peak** | **[A]** — 100k concurrent × ~10 searches/session × 5 sessions/hour ÷ 3600, smoothed × 3 for peaks. **Not measured.** |
| Searchable records | **~63,000,000** | **[A]** — 10M users + ~1.5M institutions + ~0.5M organisations + ~50M posts + ~1M locations + ~10k skills |
| Index size on disk | **~12–20 GB** | **[A]** — 190–320 bytes/document for a Meilisearch document with a few text attributes |

**What the envelope implies:**

| At | Meilisearch | PostgreSQL | Action |
| --- | --- | --- | --- |
| 100k users | ~1 GB index, ~512 MB–1 GB RAM | ~10–30 GB | One engine container. Nothing else changes. |
| 1M users | ~2 GB index, ~2 GB RAM | ~100–300 GB | **The indexer moves to its own container** so indexing stops competing with request serving. Read replica if reporting warrants. |
| 10M users | ~15 GB index, ~4–8 GB RAM | ~1–3 TB | **CE cannot shard → the licence decision returns.** See below. |

**The 10M ceiling is the one thing Q30/Q31 force into the open.** Meilisearch Community Edition has **no sharding**; sharding is an Enterprise Edition feature under **BUSL-1.1**. **[V]** Options at 10M: budget for EE, move to OpenSearch (Apache-2.0, sharded, but the operational cost in §3.4), or run multiple independent CE engines with a routing layer. **None of this needs deciding now** — but the architecture must not foreclose it, which is why §3.5's per-entity-index structure and the `SearchEngine` interface both matter at that point. **[R]**

**The honest statement:** the figures above are a **design envelope**, not a forecast. The moment the Phase 1 metrics are live, the envelope is replaced by measurement and this section is rewritten. **[R]**

## 7.5 High availability

| Component | Approach | Note |
| --- | --- | --- |
| PostgreSQL | Streaming replication + automated failover | The only component whose loss is data loss. |
| Redis | Persistence on, sentinel or managed equivalent | Sessions and rate limits. A Redis loss signs everyone out; it does not lose data. |
| MongoDB | Replica set | Notifications only. |
| **Meilisearch** | **Single instance with a persistent volume, plus snapshot + rebuild** | **CE's replication is limited.** The availability answer is **the rebuild**: a failed engine is replaced by rebuilding from PostgreSQL, and the API's Postgres fallback covers the gap. **[R]** |
| API | ≥2 instances behind Caddy | The socket.io Redis adapter already supports this. |

**The asymmetry to accept deliberately:** the search engine is the least durable component, and that is fine **because it is derived.** A search outage degrades the product; a PostgreSQL outage ends it. **Backup and redundancy effort belongs on PostgreSQL.** **[R]**

---

# 8. Phased implementation roadmap

**Eleven phases. P0, P1 can start immediately and run in parallel with P2 and P3. P2 and P3 are the critical path.**

Complexity: **S** ≈ 1–3 days · **M** ≈ 1 week · **L** ≈ 2–4 weeks · **XL** ≈ 1–2 months. **[A]** — relative effort estimates, not calendar commitments.

---

### P0 — Instrumentation and baseline

**Goal:** make the platform measurable before anything is sized.

| Area | Content |
| --- | --- |
| **Backend** | `prometheus-client` on the API. Search metrics: request count by kind, result count, zero-result flag, latency histogram (engine time and total time). Indexing-lag gauge. |
| **Frontend** | A click event on search results (`result_id`, `kind`, `rank`) — **no query text**. |
| **Database** | `search_queries` + `search_queries_daily` + the retention job. |
| **Infrastructure** | Prometheus + Grafana + Loki + exporters, on `i2hub-net`. **The eight alerts in §7.3.** |
| **Dependencies** | None. |
| **Testing** | The metrics are emitted and scrapeable; the analytics table writes a row; a query with no opt-in stores only a hash. |
| **Risks** | Low. **The risk is not doing it** — §7.4's envelope stays a guess. |
| **Complexity** | **M** |

---

### P1 — Search engine infrastructure

**Goal:** Meilisearch deployed, reachable only internally, with the engine swappable and the Postgres path intact.

| Area | Content |
| --- | --- |
| **Backend** | The `SearchEngine` interface; `MeilisearchEngine`; `PostgresSearchEngine` (today's SQL, kept permanently as the fallback). A feature flag per request. Index bootstrap with the six indexes and their settings. Health check. |
| **Frontend** | None. |
| **Database** | `search_index_jobs` (the outbox). `search_version` on the four indexed entities. |
| **Infrastructure** | The `meilisearch` service: image, named volume, health check, **no `ports:`**, master key from the environment. A third build step in the deploy workflow. A `swapIndexes`-based rebuild script. |
| **Dependencies** | P0 for the metrics; nothing else. |
| **Testing** | An engine contract test — the same query set must produce the same permitted results through both implementations. A test that the engine is not reachable from outside the Compose network. |
| **Risks** | **Medium.** The specific risk is scope creep into "make the engine do everything". **Mitigation: this phase ships the engine and the six indexes, and no new user-visible behaviour.** The Postgres path stays the default until P5. |
| **Complexity** | **M** |

---

### P1a — The Tamil validation gate

**Goal:** settle the largest remaining uncertainty in the engine decision before the directories are built on it.

| Area | Content |
| --- | --- |
| **Backend** | A corpus of ~200 real location and institution names in both scripts, plus ~50 typed queries with realistic typos and inflections. A script that indexes them, runs the queries, and reports match and ranking quality. |
| **Frontend** | None. |
| **Database** | None. |
| **Infrastructure** | None. |
| **Dependencies** | P1. |
| **Testing** | The gate itself. **Pass criteria agreed in advance**: Tamil base-form matching works; transliterated queries resolve; inflected forms are a known, documented limitation. |
| **Risks** | **This is the gate that could change the engine.** If it fails, §3.2's fallback to OpenSearch is triggered — and the operational cost of that is re-absorbed in §7. **Running it early costs days and de-risks the whole programme.** |
| **Complexity** | **S** |

---

### P2 — Location master directory ★ critical path

| Area | Content |
| --- | --- |
| **Backend** | Location ingestion (pincode, LGD, OSM). A location resolver replacing `resolvePlace()`. Radius search (`ST_DWithin`). Hierarchy traversal. The `places.ts` → database migration script. |
| **Frontend** | A location picker replacing free-text city entry on profiles. A hierarchical location facet with breadcrumbs in search. |
| **Database** | `CREATE EXTENSION postgis`. `locations`, `location_aliases`, a `location_id` on `users` / `organizations` / `institutions` / `posts`. **The `places.ts` migration** (36 states, 262 names + aliases, 63 coordinates). Backfill `users.location` → `location_id`. An `osm_import` schema for ODbL containment. |
| **Infrastructure** | The PostGIS image (`postgres:16` + `postgis`, or a custom image) — **a deliberate, tested change to the database image**. A monthly scheduled import job. |
| **Dependencies** | **OSM ODbL containment design (Q32=A).** The pincode and LGD datasets. Blocks P6 (Q8=D radius) and P4 (institution locations). |
| **Testing** | Hierarchy integrity (no orphans, correct levels). Coordinate sanity (every point inside India's bounding box). Alias resolution for the known cases (`trichy`→`tiruchirappalli`, `bombay`→`mumbai`, `pondicherry`→`puducherry`, `bangalore`→`bengaluru`). A regression test that the migrated `places.ts` behaviour is identical to the database behaviour. |
| **Risks** | **High.** (a) PostGIS changes the database image and the volume format — the deploy path must be tested end to end. (b) The OSM `admin_level` → Indian administrative tier mapping is **assumed, not verified** — verify against a sample extract before building the hierarchy on it. (c) `users.location` backfill will mis-resolve ambiguous free text ("Chennai Gate, Old Delhi"). **Mitigations: verify admin levels empirically; dry-run the backfill and review the unmatched rows; keep `resolvePlace` alive as a fallback until the backfill is validated.** |
| **Complexity** | **XL** |

---

### P3 — Institution master directory ★ critical path

| Area | Content |
| --- | --- |
| **Backend** | Ingestion (UDISE+, AISHE, OSM). The alias resolver with confidence scoring. The **duplicate-detection report** and merge workflow. The "suggest a missing institution" submission endpoint. An admin review surface. |
| **Frontend** | The institution picker (replacing free-text entry in profiles and the alert builder). The institution detail page showing aliases and provenance. The "suggest an institution" action. |
| **Database** | `institution_types`, `institution_aliases`. Extend `institutions` and `recognised_institutions` (`name_ta`, `state`, `district`, `location_id`, `code`, `verified`, `status`). `source_refs` for multiple external ids per record. **Backfill `user_education.institution_id` and `user_employment.institution_id`** via the alias resolver above a confidence threshold; everything below goes to review. |
| **Infrastructure** | Ops-only import scripts (run manually, not on deploy). Import staging tables. |
| **Dependencies** | **AISHE licence verification (Q33=A) — a gate before the first import.** UDISE+ and AISHE extracts. **P2 for institution locations.** Blocks P6 (Q12=B) and P4. |
| **Testing** | Normalisation determinism. Match-confidence against a hand-labelled set of ~100 real institution names. Backfill dry-run on the local database. Merge correctness — a merged institution must repoint `user_education`, `institution_members` and `institution_departments`. |
| **Risks** | **High — the phase most likely to produce bad data.** (a) The alias resolver auto-links the wrong institution, visibly. (b) The AISHE licence is unconfirmed. (c) OSM ODbL contaminates the product tables. (d) A wrong backfill is hard to undo. **Mitigations: dry-run mode that reports without writing; a deliberately conservative threshold; a full reversal path; both licence questions settled before the first production import.** |
| **Complexity** | **XL** |

---

### P4 — Skills, organisation aliases, employment consolidation, peer reviews

| Area | Content |
| --- | --- |
| **Backend** | The `skillCatalog.ts` → `skills` migration. The employment consolidation (§2.4): canonicalise `org_members` → employment rows, then `org_affiliations`, then repair the free text. The `peer_reviews` entity: create, list, moderation, visibility. The alias resolver shared by all three. |
| **Frontend** | A skill picker with domain grouping and aliases. The employment editor writing canonical links. A peer-review form and list. The org alias editor. |
| **Database** | `skills`, `skill_aliases`, `user_skills`, `post_skills`, `organization_aliases`, `peer_reviews`. `users.headline` (Q20=B). **`users.visibility_people` from usernames to user ids** (Q12=B). `organizations.display_name` / `alt_name` / `state` / `district` / `location_id`. `post_categories` formalising the 15 codes. |
| **Infrastructure** | None. |
| **Dependencies** | P2 and P3 (the canonical links are the input to the consolidation and to the visibility model). |
| **Testing** | The skill catalogue migrates with no loss and no duplicates. The consolidation preserves every real employment and drops none. The peer-review visibility rules. `visibility_people` resolution handles usernames that no longer exist. |
| **Risks** | **Medium-high.** The employment consolidation touches profile data for every user. **Mitigation: migrate to a shadow column first, compare row by row, then cut over** — the same technique the alert-rule work already used successfully (§8.6 of the engineering baseline, where 125 ms replaced 17.9 s with "the same ids as before, checked page by page"). |
| **Complexity** | **L** |

---

### P5 — Unified search API and autocomplete

| Area | Content |
| --- | --- |
| **Backend** | `/api/search/unified`, `/api/search/suggest/v2`, the per-category endpoints, `/api/locations/near`, `/api/search/spellcheck`. The **authorisation re-check** step. The re-scoring step. The anonymous path (§5.2). |
| **Frontend** | The unified results page: grouped sections with counts, "See all" deep links, keyboard navigation across a flat list, highlighted matches. The typeahead extended to six kinds with the same filters as the results page (Q5=A). The sort toggle for posts (Q17=C). |
| **Database** | None. |
| **Infrastructure** | None. |
| **Dependencies** | **P1, P2, P3, P4.** The first phase whose output depends on all the data work. |
| **Testing** | **The security regression suite — a release gate.** A person who is blocked, private, inactive, opted-out or newly-erased must never appear, with the engine populated, with it stale, and with it returning a superset. A parity test: the engine's permitted results and the Postgres path's results agree. A snapshot test of the group ordering. A test that no total is exposed for the people kind. |
| **Risks** | **Medium-high.** The specific risk is the **authorisation regression** — the engine returning something the API would not. **Mitigation: the security regression suite is a release gate, and the Postgres re-check is mandatory, never optional.** The second risk is that six kinds in a typeahead is visually heavy — **it needs a design review, not just a component.** |
| **Complexity** | **L** |

---

### P6 — Ranking and the visibility model

| Area | Content |
| --- | --- |
| **Backend** | The re-scoring signals (§6.3). The **custom-visibility permission test** (§6.5) — `visibility_people` by id, audience matching against canonical institution and organisation links. The verified boost and filter (Q19=C). The popularity tiebreaker. |
| **Frontend** | The sort toggle. The "verified" filter chip. The visibility-aware result rendering. |
| **Database** | The canonical links are the input; no new tables. |
| **Infrastructure** | None. |
| **Dependencies** | **P2, P3, P4 — hard.** Q12=B cannot be implemented before the canonical links exist. P5 for the pipeline. |
| **Testing** | The visibility matrix — every combination of public/private/custom × audience × viewer relationship — asserted against a fixture set. Block exclusion in both directions. The signal ordering, asserted so that a weak match never outranks a strong one. |
| **Risks** | **Medium.** The risk is the visibility model being subtly wrong in a way that over-includes. **Mitigation: the API re-checks against Postgres on every result, so the blast radius of a mistake is a wrong result, not a data leak — but the test matrix must be exhaustive.** |
| **Complexity** | **L** |

---

### P7 — Relevance optimisation and search analytics

| Area | Content |
| --- | --- |
| **Backend** | The analytics table and the daily rollup. The click event. The reconciliation job. The "did you mean" generator. The synonym sync from the alias tables into the engine's synonym settings. The admin synonym CRUD. The relevance tuning loop: attribute weights, `minWordSizeForTypos`, `disableOnWords` for abbreviations, `matchingStrategy`. |
| **Frontend** | "Did you mean" suggestions. A synonym admin screen. The relevance tuning dashboard (Grafana). |
| **Database** | `search_synonyms`. The rollup and retention jobs. |
| **Infrastructure** | The reconciliation job on a schedule. Grafana dashboards for search. |
| **Dependencies** | P5, P6. |
| **Testing** | No raw query text is stored without opt-in. The k-anonymity threshold is enforced. Retention works. A deliberately corrupted index is detected by reconciliation. The synonym sync is idempotent. |
| **Risks** | **Medium.** (a) **Analytics that leak query text are a privacy incident** — the opt-in and k-anonymity rules are non-negotiable and must be tested. (b) **Relevance tuning without a judged query set is guesswork** — the judgement set (50–100 queries with expected results, human-reviewed on a regular cadence) must be built **before** tuning starts. |
| **Complexity** | **M** |

---

### P8 — Load testing and production rollout

| Area | Content |
| --- | --- |
| **Backend** | Load tests against an extended `iihub_scale`. The indexer as a separate container. The engine-down degradation path. |
| **Frontend** | Response caching for the typeahead and the results page. Request coalescing. Debounce tuning. |
| **Database** | `REINDEX` scheduling for the trigram indexes at scale. A partitioning assessment for `posts` and `audit_log`. Read replicas if warranted. |
| **Infrastructure** | A staging environment sized like production. The dashboards and alerts live. **The restore drill.** The rebuild runbook. `docs/runbooks/deployment-rollback.md` out of DRAFT. |
| **Dependencies** | Everything. |
| **Testing** | A load test per kind. A spike test. A 24-hour soak. **A chaos test: kill the engine — the API must degrade to the Postgres path, not fail.** A full rebuild timing. **The restore drill.** |
| **Risks** | **High.** (a) The engine's availability becomes search's availability — **the Postgres fallback is the mitigation and must be tested.** (b) A production engine deployment is a one-way door in practice — **the rollback must be rehearsed.** (c) The CE/EE licence boundary at 10M (§7.4). |
| **Complexity** | **L** |

---

## 8.1 Dependency graph and the critical path

```
P0  Instrumentation ──────────────────────────────────────────┐
                                                               │
P1  Engine + infra ──► P1a Tamil gate                          │
   │                                                           │
   ├──► P2  Location master (XL) ──┬──► P4  Skills / aliases / │
   │       (PostGIS, OSM, pincode)  │    employment / reviews │
   │                                │         │               │
   └──► P3  Institution master (XL) ┴────────►│               │
           (UDISE+, AISHE, OSM)                │               │
                                                ▼               ▼
                                          P5  Unified API + autocomplete
                                                        │
                                                        ▼
                                          P6  Ranking + visibility model
                                                        │
                                                        ▼
                                          P7  Relevance + analytics
                                                        │
                                                        ▼
                                          P8  Load test + production rollout

  ★ P2 and P3 are the critical path. They are gated on EXTERNAL DATASETS
    and TWO LICENCE VERIFICATIONS (Q32, Q33). Neither can be compressed
    by adding engineers.
```

**Total: eleven phases, of which two are XL and gated on external inputs.** The honest statement is that **this is a multi-quarter programme, and roughly 60% of the elapsed time sits in P2 and P3.** If release 1 must be sooner, the levers are: drop radius search (Q8=D → B/C), drop institutions from release 1 (Q7=C → A), or defer Tamil (Q13=B → A). **Each of those is a scope decision, not an engineering one.** **[R]**

---

# 9. Open items, risks and gates

## 9.1 Still needing your confirmation

| # | Item | Proposed | Section |
| --- | --- | --- | --- |
| 1 | **The five proposed answers** (Q12 immediacy, Q18 priority, Q19 popularity, Q29 approach, Q35 message-history search, Q37 module list) | As proposed in §0.4 | §0.4 |
| 2 | **`users.headline`** — Q20=B requires a field the schema says was *"deliberately"* removed | Add it back, `VarChar(160)` | §2.3 |
| 3 | **The auto-link confidence threshold** for Q22=C | Start conservative; tune from the dry run | §4.9 |
| 4 | **The post-sort default in the new unified experience** | Relevance; recency preserved on the old endpoint | §6.2 |
| 5 | **The anonymous-search definition** | §5.2 | §5.2 |
| 6 | **A named owner for the licence verifications** (Q32 OSM/ODbL, Q33 AISHE) | — | §4.8 |
| 7 | **The release-1 date**, given the critical path | — | §8.1 |

## 9.2 The top five risks

| # | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| 1 | **The authorisation regression** — the engine returns something the API would not | Medium | **Severe** | The Postgres re-check is mandatory; the security regression suite is a release gate (P5). The engine is never given a permission filter. |
| 2 | **The data work slips** — P2/P3 are gated on external datasets and licence questions | **High** | **Severe** | Start both immediately and in parallel; run the licence verifications in week one; build the ingestion pipeline against a sample extract before the full data lands. |
| 3 | **The Tamil quality is insufficient** | Medium | Medium–High | The **P1a gate** before anything is built on it. `localizedAttributes` with the `ta` locale, Tamil stopwords, and Q15=C's transliteration path. OpenSearch is the fallback, behind a swappable interface. |
| 4 | **The indexer competes with request serving** at scale | Medium | Medium | Move the indexer to its own container at 1M+ (P8). `SKIP LOCKED` chunked claims, already proven at 646 rows/s. |
| 5 | **No traffic baseline** — every capacity statement is an assumption | **Certain** | Medium | P0 ships first, and §7.4 is explicitly labelled a design envelope, not a forecast. |

## 9.3 The validation gates

**Five gates, each of which can stop the programme at a known, cheap point.** **[R]**

| Gate | When | Passes if | If it fails |
| --- | --- | --- | --- |
| **G1 — Tamil** | P1a | Tamil base-form matching works and transliterated queries resolve | Reconsider OpenSearch (§3.2) |
| **G2 — Licence** | Before the first import | The OSM and AISHE licence positions are confirmed in writing | Delay P3's import; the pipeline and the schema still land |
| **G3 — Auto-link precision** | P3 dry run | The auto-linked set is correct at the chosen threshold | Raise the threshold; more goes to review |
| **G4 — Authorisation** | P5 | The security regression suite passes with the engine populated, stale, and over-inclusive | **Stop the release.** This gate is not waivable |
| **G5 — Restore** | P8 | A restore from backup plus an index rebuild completes and reconciles, and the time is recorded | Fix the backup path before the production rollout |

---

*End of document. Architecture finalised from your answers. **No implementation has started** — no code, schema, dependency, container, workflow or infrastructure has been changed. Companion documents: `docs/search/search-engine-architecture-discovery.md` (the data-ownership audit this is built on) and `docs/search/search-platform-discovery.md` (the earlier assessment).*
