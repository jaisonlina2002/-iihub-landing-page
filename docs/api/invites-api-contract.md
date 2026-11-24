# Team invitations: frontend API contract

The invite and accept screens are built and currently run on a mock
(localStorage) in frontend/web/src/features/organization/invitations.ts. When the backend is
ready, only the functions in that file change to fetch calls.

POST   /org/:orgId/invitations        body { email, role }  -> Invitation
GET    /org/:orgId/invitations        -> Invitation[] (pending only)
DELETE /org/:orgId/invitations/:id    -> 204
GET    /invitations/:token            -> { orgName, role, email } | 404 | 410
POST   /invitations/:token/accept     -> 204 | 404 | 410 (expired)

Invitation = { id, email, role, status, invitedAt, expiresAt }
status     = 'pending' | 'accepted' | 'revoked' | 'expired'

Open decisions (product):
- Roles beyond a single admin
- Whether invitations are sent by email
- Invitation expiry period