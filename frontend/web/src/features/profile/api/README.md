# api

Calls to profile-service: profile, profile set-up, privacy, a person’s activity, public profiles.

## What is inside

| Name | What it is |
|---|---|
| `activity.ts` | Exports `ActivityKind`, `ActivityItem`, `parseActivity`, `fetchActivity`, `fetchPublishedPosts`... |
| `people.ts` | Exports `PersonHit`, `OrgHit`, `PostHit`, `SearchKind`, `SearchSuggestions`... |
| `privacy.ts` | Client for the privacy settings (`GET` and `PUT /api/profile/privacy`). |
| `profileSetup.ts` | Exports `ProfileStep1Payload`, `ProfileStep2Payload`, `Certification`, `ProfileStep3Payload`, `ProfileSetupData`... |

Tests: 1 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
