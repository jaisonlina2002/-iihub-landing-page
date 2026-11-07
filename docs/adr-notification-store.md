# ADR (proposed): where notifications are stored at 10 million users

Status: **proposed, needs a CR/ADR sign-off** (the Sprint 6 baseline says PostgreSQL).
Date: 2026-11-07

## Context

- Target: 10 million users. Assume 2M daily active users and ~10 notifications each:
  **~20M new rows/day, ~1.2B rows at the 60-day retention, ~20M rows/day to expire.**
- Sprint 6 baseline (PDF + Excel) puts `notifications` and `notification_preferences` in PostgreSQL.
- Master Doc 7.2.2 lists Notifications under PostgreSQL and 7.7.8 indexes
  `notifications(user_id, is_read, created_at)`; Master Doc 7.2.3 does not list them under MongoDB.
- The schema reference sheet (MongoDB tab) still lists a `notifications` collection. That sheet is older: the
  same sheet's `audit_logs` was already moved to PostgreSQL by ADR-013.

## What breaks first in one PostgreSQL table

1. Retention. Deleting ~20M rows a day leaves dead tuples and index bloat; vacuum falls behind.
2. Size. ~1.2B rows with an unread-first composite index outgrows memory; every write touches 2-3 indexes.
3. Fan-out. One post by an organisation with 1M followers is 1M inserts.

## Options

| Option | Retention | Dedupe on `event_id` | Cost |
|---|---|---|---|
| A. PostgreSQL, one table (today) | batched DELETE, bloat | unique constraint | none, but fails at this scale |
| B. PostgreSQL, partitioned by day/week | drop a partition, no vacuum | unique must include the partition key, so dedupe moves to Redis `SET NX` | stays in the baseline stack |
| C. MongoDB, sharded by hashed `user_id` | TTL index (60 days), no job | unique index `(user_id, event_id)` | a second database to run; needs a CR |

## Recommendation

**C for the notification rows, PostgreSQL for `notification_preferences`** (one small relational row per user).
Every read is "this user's notifications", which is the shard key. B is the fallback if the team will not run
MongoDB for this; it keeps the baseline stack at the cost of moving dedupe to Redis.

Regardless of A/B/C:

- Unread count lives in Redis and is moved atomically (done: `NotificationCacheService.adjustUnread`); never `count(*)`.
- Lists use keyset cursors (done: `GET /api/notifications?cursor=`); no OFFSET, no total.
- Notifications from organisations with large follower counts are computed on read or fanned out through a queue,
  never one synchronous insert per follower.
- Keep `NotificationsService` as the only caller of the store, so the store can be swapped behind it.

## Not measured

None of the volume figures above are measured; they are planning assumptions. Before choosing, load-test the
chosen store with `EXPLAIN (ANALYZE, BUFFERS)` (or `explain()` on Mongo) on at least 100M seeded rows.
