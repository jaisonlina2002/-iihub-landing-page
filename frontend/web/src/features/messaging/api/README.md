# api

Calls to messaging-service (`/api/messaging/*`) and the shapes they answer with. Sends carry a client-generated id, so a retry after a network flap never creates a duplicate.

## What is inside

| Name | What it is |
|---|---|
| `messaging.ts` | The inbox, threads, sending, read pointers, accept/decline, report, block, the profile's can-message check, settings, presence heartbeat. |


_Keep this file current when you add, move or remove files here._
