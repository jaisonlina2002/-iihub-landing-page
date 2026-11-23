# mongodb

MongoDB data: what is stored, its indexes and how long it is kept. The code that
reads and writes it is `backend/apps/notification-service/notifications/notification.store.ts`;
nothing else touches MongoDB.

## Collections

| Collection | Owner | What it holds | Kept |
|---|---|---|---|
| `notifications` | notification-service | One document per notification shown in the bell | **60 days**, then MongoDB deletes it (TTL index) |

## Indexes on `notifications`

Created by the app at start-up (a no-op when they exist):

| Name | Keys | Why |
|---|---|---|
| `user_event_unique` | `user_id`, `event_id` (unique) | One event never notifies a person twice, also on a retry. Keyed by user so the collection can be sharded on `user_id` later |
| `user_list` | `user_id`, `deleted_at`, `created_at` desc, `_id` desc | The bell list, keyset-paged |
| `user_unread` | `user_id`, `read_status`, `deleted_at` | The unread count |
| `actor` | `actor_id` | Erasing a person also removes notifications that quote them |
| `retention_ttl` | `created_at` (TTL 60 days) | Retention without a sweep job |

## Personal data

A notification holds the recipient's id and, often, another person's name and id
(the actor). Account deletion removes both kinds (`actor` index). Retention and
deletion duties: `docs/legal/india-privacy-baseline.md`.
