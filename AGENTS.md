# AGENTS.md — how to work in this repo

## Standing scale requirement

**Build for more than 1 lakh (100,000+) users.** This is not a future milestone;
it is the assumption behind every change. Before writing code, ask what the
query, endpoint or job does at 100k users, 3k concurrent sessions, 1M posts and
5M engagement rows.

Full envelope, evidence and gap list: **`docs/engineering-baseline.md`.** Read it
before touching the feed, posts, credits, uploads, auth or anything that lists
rows.

Non-negotiable consequences:

1. **Bounded reads.** Every list route has a hard `limit` cap and a stable total
   order. Keyset pagination for time-ordered lists, never `OFFSET` on hot paths.
2. **New query ⇒ index in the same migration.** Include the `WHERE`/`ORDER BY`
   columns; prefer partial/composite indexes.
3. **No `count(*)` on a hot path.** Cache it or drop it.
4. **No third-party call in a user-facing request.** Email, SMS, malware scans,
   webhooks-out and exports go through a queue.
5. **No bytes on local disk.** Uploads go to object storage behind a CDN; the
   local implementation is dev-only.
6. **Money paths are transactional and idempotent** — lock, ledger insert and
   balance update in one transaction; a replay returns the first result.
7. **Rate-limit buckets are per-user for authenticated routes**, per-IP only for
   anonymous ones. A college campus is one IP.
8. **Security defaults are financial-grade**: no token in JS-reachable storage,
   short-lived access tokens, server-side revocation, HSTS/CSP on every host.

Claiming something scales requires `EXPLAIN (ANALYZE, BUFFERS)` on ≥ 1M seeded
rows, or an explicit note that it was not measured.

## Repo conventions

- Backend: `services/identity-access` (NestJS + Prisma + Redis). Web:
  `apps/web` (Next.js).
- Tests need `NODE_OPTIONS=--experimental-vm-modules` for the backend.
- Web gates: `npx tsc --noEmit`, `npx jest`, `next lint`.
- Money and post-visibility rules each live in **one** function — change them
  there, not at call sites.
- Never commit or push without an explicit go-ahead. No AI attribution in commit
  messages.
