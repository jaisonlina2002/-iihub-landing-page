# contracts

Types shared between services: the shape of events (and later request and
response shapes). A contract changes only by adding optional fields; anything
else is a new version.

## What is inside

| Name | What it is |
|---|---|
| `events.ts` | `EventEnvelope`, `NewEvent`, the subject rule `i2hub.<service>.<entity>.<verb>.v<N>` (`isEventSubject`), the stream name and header names. |


_Keep this file current when you add, move or remove files here._
