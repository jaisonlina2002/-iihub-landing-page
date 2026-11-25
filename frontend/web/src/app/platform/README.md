# Platform admin review

The web half of the platform-admin flow (S5-X8). The server already has the
login, list and decision API; these pages give a reviewer the door and the
queue:

- `login/page.tsx` — sign in with the platform admin's own email and password.
- `page.tsx` — list organisations and institutions, filter by status/kind/name,
  and approve, reject, suspend or reinstate. Reject and suspend ask for a
  reason, as the API requires.

A 401 sends the admin back to `/platform/login`. The API calls live in
`@/features/platform/api/platform`.
