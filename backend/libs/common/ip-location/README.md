# ip-location

City lookup from the shortened IP network, for the signed-in devices list. Offline database, no outside call.

## What is inside

| Name | What it is |
|---|---|
| `geo-location.service.ts` | Logic for geo location. `GeoLocationService`: `onModuleInit()`, `useReader()`, `locate()`, `locateParts()` |
| `geo.module.ts` | Wires this module together (NestJS): its controllers, services and imports. |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
