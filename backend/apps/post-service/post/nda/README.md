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

## Owner consent (2026-11-27)

A gated post (Ready for patent or Patented) needs its owner's tick on the
composer's terms: owner or authorised representative, consent to publish, and
the early-disclosure warning. It is saved as `details.ipPublicationConsent` =
the wording version (`IP_CONSENT_VERSION` in feed-service/posts/post-visibility.ts,
mirrored in the web post-schema.ts). `PostsService.publish()` and edits of a
live gated post answer 422 without it, and each consent is audited as
`ip_publication_consent` with the version. The key never reaches readers
(`publicDetails`). The composer and the patent record also show that the
platform is not affiliated with the Intellectual Property Office of India.

_Keep this file current when you add, move or remove files here._
