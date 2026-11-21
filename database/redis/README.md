# redis

Redis holds short-lived data only: sessions, one-time codes, rate-limit counters
and caches. Nothing here is the only copy of anything important. The client is
`backend/libs/cache`; every key below expires on its own (the code that writes it
sets the expiry).

## Key families (from the code, 21 Nov 2026)

| Prefix | Owner | What it is |
|---|---|---|
| `session:*` | identity-service | Signed-in sessions (read by notification-service to end live connections) |
| `trusted:*` | identity-service | Trusted devices (skip the code on a known device) |
| `otp:code:*`, `otp:cooldown:*`, `otp:attempts:*` | identity-service | One-time codes, resend cooldown, wrong-code attempts |
| `oauth:google:state:*`, `oauth:google:pending:*` | identity-service | Google sign-in round trip |
| `rate:*` (login, failed-login, registration, otp, upload, upload-day, search, notif-list, nda-sign, oauth, unsubscribe, user, domain-status…) | libs/rate-limit | Request-limit counters: per user when signed in, per IP otherwise |
| `invites:*` | libs/rate-limit | Invitation sending limit |
| `notif:*` | notification-service | Unread count and latest-notification cache for the bell |
| `wallet:*` | notification-service | Wallet notification de-duplication |
| `digest:*`, `unsubscribe-digest:*` | libs/mail | Daily digest bookkeeping and one-click unsubscribe |
| `suggestions:*` | relationship-service | Cached "people you may know" |
| Socket.IO adapter channels | notification-service | Live updates shared between backend copies |

When a service is carved out, it keeps its own prefixes; no service reads another
service's keys except where noted above.
