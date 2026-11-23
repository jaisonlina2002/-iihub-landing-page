# notifications

The in-app notifications: the bell, live updates over Socket.IO, notification preferences, unsubscribe links and retention.

## What is inside

| Name | What it is |
|---|---|
| `dto/` | Request body shapes and their validation rules. |
| `dashboard-live.service.ts` | Logic for dashboard live. `DashboardLiveService`: `onModuleInit()`, `onModuleDestroy()`, `handle()` |
| `notification-cache.service.ts` | Logic for notification cache. `NotificationCacheService`: `refreshUnreadCount()`, `adjustUnread()`, `getUnreadCount()`, `setLatest()` |
| `notification-retention.service.ts` | Logic for notification retention. `NotificationRetentionService`: `onApplicationBootstrap()`, `onModuleDestroy()`, `sweep()` |
| `notification-types.ts` | Exports `NotificationType`, `CRITICAL_TYPES`, `PREFERENCE_FOR_TYPE`, `PreferenceKey`, `CRITICAL_PATH`... |
| `notification.store.ts` | `NotificationStore`: `onModuleInit()`, `onModuleDestroy()`, `collection()`, `insert()`, `insertMany()`, `list()`... |
| `notifications.controller.ts` | HTTP endpoints under `/api/notifications`. |
| `notifications.gateway.ts` | `NotificationsGateway`: `afterInit()`, `handleConnection()`, `emitToUser()`, `emitLocalToUser()`, `endSessions()` |
| `notifications.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |
| `notifications.service.ts` | Logic for notifications. `NotificationsService`: `eventIdFor()`, `write()`, `writeMany()`, `notifyWallet()`, `bellOn()`, `unsubscribeDigest()`... |

Tests: 9 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

## Facts

- **Routes:** `/api/notifications`
- **PostgreSQL tables used** (Prisma model names): `institutionMember`, `notificationPreference`, `orgMember`, `user`
- **Background work:** `notification-retention.service.ts` (runs on a timer inside the process)
- **Uses these modules:** `identity-service`, `media-service`
- **Runs in:** core (requests) and async (background work) on staging, started by apps/platform. Locally: the one backend container.
- **Personal data:** what is kept and for how long, and how account deletion reaches it: `docs/legal/india-privacy-baseline.md`.


_Keep this file current when you add, move or remove files here._
