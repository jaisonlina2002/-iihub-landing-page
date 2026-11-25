# api

Calls to profile-service: profile, profile set-up, privacy, a person’s activity, public profiles.

## What is inside

| Name | What it is |
|---|---|
| `activity.ts` | Exports `ActivityKind`, `ActivityItem`, `parseActivity`, `fetchActivity`, `fetchPublishedPosts`... |
| `people.ts` | Exports `PersonHit`, `OrgHit`, `PostHit`, `SearchKind`, `SearchSuggestions`... |
| `privacy.ts` | Client for the privacy settings (`GET` and `PUT /api/profile/privacy`). |
| `profileSetup.ts` | Exports `ProfileStep1Payload`, `ProfileStep2Payload`, `Certification`, `ProfileStep3Payload`, `ProfileSetupData`... |

Tests: 2 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).

Step 2 sends identifiers with `preserveIds`; resume additions use `appendOnly`
so existing education and employment rows are not rewritten. Deploy the backend
that supports these optional fields before this frontend.
Resume review requires a complete profile response and uses bounded reads and
saves; a timed-out save must be refreshed before retrying.

_Keep this file current when you add, move or remove files here._
