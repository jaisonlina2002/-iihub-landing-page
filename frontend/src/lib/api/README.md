# api

One file per backend area: the functions that call the API and the types of what comes back.

## What is inside

| Name | What it is |
|---|---|
| `academic.ts` | The institution's academic lists (departments and courses & programmes), read and written through the one session the organisation workspace runs on. |
| `account.ts` | The signed-in person's account details (`GET /api/auth/me`): who they are to the system, as opposed to what their profile says. |
| `activity.ts` | Exports `ActivityKind`, `ActivityItem`, `parseActivity`, `fetchActivity`, `fetchPublishedPosts`... |
| `affiliations.ts` | Exports `PageKind`, `PageRef`, `PersonOnPage`, `PeoplePage`, `AdminPerson`... |
| `alerts.ts` | Exports `AlertConditions`, `Alert`, `AlertList`, `Place`, `PlaceKind`... |
| `api-error.ts` | Exports `normalizeApiError` |
| `applications.ts` | Applications between individuals and entity posts: what the detail page renders, the individual's own list, and the receiving org/institution's list. |
| `associations.ts` | A person's institution links and the institution side: requests, invites, the Student Directory and student details. |
| `auth.ts` | Internal API client for the auth flows. |
| `client.ts` | Exports `API_BASE_URL`, `resolveTimeoutMs`, `ApiError`, `isApiError`, `getErrorMessage`... |
| `document-access.ts` | Exports `AttachmentAccess`, `AccessRequestStatus`, `AccessDecision`, `AccessRequest`, `AccessStatus`... |
| `drafts.ts` | Exports `ServerPost`, `DraftInput`, `DraftUpdateInput`, `PublishResult`, `DraftCallFailure`... |
| `engagement.ts` | Exports `PostStats`, `NO_STATS`, `PostComment`, `CommentPage`, `COMMENT_MAX`... |
| `feed.ts` | Exports `FEED_ROUTE`, `FEED_DOMAIN_IDS`, `FeedDomainId`, `FeedAccountType`, `FeedEducationEntry`... |
| `health.ts` | Exports `HealthCheckDetail`, `HealthPayload`, `HealthCheckResult`, `CheckHealthOptions`, `summariseChecks`... |
| `index.ts` | Index. |
| `loginActivity.ts` | Where the signed-in person is signed in, and how they got there (M2-6-12A, M2-6-12B). |
| `logo.ts` | The organisation/institution logo: status, upload and removal. |
| `media.ts` | Image uploads (profile photo, cover, logos, post images). |
| `nda.ts` | Exports `NdaStatus`, `NdaInboxItem`, `NdaInboxPage`, `signNda`, `fetchNdaInbox`... |
| `network.ts` | Exports `NetworkPerson`, `NetworkPage`, `Connection`, `PendingRequest`, `FollowedOrg`... |
| `notifications.ts` | Exports `NotificationItem`, `NotificationsResponse`, `NotificationPreferences`, `fetchNotifications`, `fetchUnreadCount`... |
| `org.ts` | Internal API client for the ORGANISATION track (M2-4-12). |
| `orgProfile.ts` | Client for the organisation / institute profile (`GET` and `PUT /api/org/profile`). |
| `pages.ts` | Exports `PageListItem`, `pageHref`, `pageInitials`, `parsePageList`, `fetchPageList` |
| `people.ts` | Exports `PersonHit`, `OrgHit`, `PostHit`, `SearchKind`, `SearchSuggestions`... |
| `post-attachments.ts` | Exports `PostAttachment`, `isNetworkFailure`, `listPostAttachments`, `uploadPostAttachment`, `removePostAttachment` |
| `posts.ts` | Exports `fetchPostCatalog`, `fetchCreditCheck` |
| `posts.types.ts` | Contract types (docs/M2-5-PST-02-api-contract.md). |
| `privacy.ts` | Client for the privacy settings (`GET` and `PUT /api/profile/privacy`). |
| `profileSetup.ts` | Exports `ProfileStep1Payload`, `ProfileStep2Payload`, `Certification`, `ProfileStep3Payload`, `ProfileSetupData`... |
| `public.ts` | Exports `fetchPublicCover` |
| `sessionActivity.ts` | Exports `reportSessionActivity` |
| `sessionRefresh.ts` | One place that decides when the browser may ask for a fresh sign-in. |
| `user-message.ts` | What a person reads when a request fails. |
| `wallet.ts` | Exports `WALLET_HISTORY_ROUTE`, `AccountType`, `WalletEntry`, `WalletPage`, `WalletState`... |

Tests: 13 file(s) next to the code they test (`*.spec.ts`, `*.test.ts(x)`).


_Keep this file current when you add, move or remove files here._
