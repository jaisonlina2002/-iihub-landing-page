# messaging

Conversations, messages and message requests. Postgres is written first; live events go out on each person's existing notifications socket (`chat:*`). Tables: `conversations`, `conversation_participants`, `messages`, `message_reports`, `messaging_settings` (migration `20261124100000_messaging`).

## What is inside

| Name | What it is |
|---|---|
| `messaging-policy.ts` | The ONE rule for who may message whom (verified, no block, under-18/unknown age = connections only, the recipient's setting). |
| `safety-shield.ts` | Server-side rules: fee/UPI asks flagged, contact details to young users held, short links warned. |
| `messaging.service.ts` | Inbox, threads, idempotent send, requests (accept/decline), read pointers, clear chat, report, block, settings, presence, reply window, unread cache. |
| `messaging-attachment-scan.service.ts` | Quarantine-to-ClamAV async scan and retention purge for `message_attachments`. |
| `messaging-context.service.ts` | The thread header's trust strip (verified facts) and pinned post card. |
| `messaging-worker.service.ts` | Worker role only: expires unanswered requests after 14 days; opt-in email alerts (a count, never the text). |
| `messaging.controller.ts` | The `/api/messaging/*` routes. |
| `messaging.module.ts` | Wires the above. |
| `messaging.constants.ts` | Limits, purposes, decline wording, event names. |
| `uuidv7.ts` | Time-ordered ids for the new tables. |
| `dto/` | Request validation. |

Tests: `messaging-policy.spec.ts` (rule, shield, ids) and `messaging.integration.spec.ts` (real Postgres).


_Keep this file current when you add, move or remove files here._
