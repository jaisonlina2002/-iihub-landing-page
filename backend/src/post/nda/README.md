# nda

Non-disclosure agreements a reader accepts before seeing protected documents.

## What is inside

| Name | What it is |
|---|---|
| `nda.controller.ts` | HTTP endpoints. |
| `nda.dto.ts` | Request body shape and its validation rules. |
| `nda.policy.ts` | NDA gating (project plan objective #5). |
| `nda.service.ts` | Logic for nda. `NdaService`: `state()`, `statesFor()`, `unlocks()`, `sign()`, `inbox()`, `decide()`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
