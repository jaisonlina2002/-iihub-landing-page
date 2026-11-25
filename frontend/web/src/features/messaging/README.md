# messaging

Messaging: the bar's Messages button (all your chats), the /messages page, the profile Message button and the messaging settings. Matches backend messaging-service. Spec: `docs/features/direct-messaging-spec.md`.

## What is inside

| Name | What it is |
|---|---|
| `api/` | Calls to messaging-service: the inbox, a thread, sending, read pointers, requests, report, block, settings. |
| `components/` | The bar menu, the conversation list, the thread, the composer, the Message button, settings, and the bottom sheet they use. |
| `hooks/` | The live updates (one shared socket per tab). |


_Keep this file current when you add, move or remove files here._
