# messaging-service

One-to-one messaging between people: "outreach to outcome". Spec: `docs/features/direct-messaging-spec.md`. Runs in the core (`http`) container; its two background jobs run only in the `worker` role.

## What is inside

| Name | What it is |
|---|---|
| `messaging/` | The messaging module: rules, routes, service, safety shield and background jobs. |


_Keep this file current when you add, move or remove files here._
