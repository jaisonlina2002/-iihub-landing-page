# apps

One folder per service of the target architecture (docs/architecture/system-design.md). Today they all run as one program, started by platform/; each service gets its own start file and container when it is carved out.

## What is inside

| Name | What it is |
|---|---|
| `admin-service/` | Admin service: tools for platform staff, such as verifying organisations and institutions. |
| `feed-service/` | Feed service: the feed, likes, reshares, comments and replies, and a person's own post statistics. |
| `identity-service/` | Identity service: sign-up, sign-in, sessions and signed-in devices, roles, Google sign-in, one-time codes, and the account itself (details, export, deletion). |
| `media-service/` | Media service: uploaded images (storage, signed links, scanning, the image worker), the checks every upload must pass, and the start file of the image sandbox container. |
| `messaging-service/` | Messaging service (future): one-to-one chat (docs/features/direct-messaging-spec.md). |
| `notification-service/` | Notification service: the in-app bell, live updates (Socket.IO), notification preferences, custom alerts and the daily digest. |
| `organization-service/` | Organization service: organisation and institution pages, workspace dashboard, verification, departments and courses, the People tab, and logos. |
| `payment-service/` | Payment service (future): buying credits through a payment provider. |
| `platform/` | Temporary start-up that runs every service as one program (main.ts, app.module.ts) and runs as the core (APP_ROLE=http) and async (APP_ROLE=worker) containers. |
| `post-service/` | Post service: writing and publishing posts (drafts, attachments, protected documents, NDAs) and applications to job and internship openings. |
| `profile-service/` | Profile service: a person's own profile (editing, education, employment, skills, resume) and public profiles of other people. |
| `relationship-service/` | Relationship service: connections, invitations, follows, blocks, suggestions, and sending an organisation's posts to its followers. |
| `search-service/` | Search service: searching people (later posts and organisations). |
| `wallet-service/` | Wallet service (to be carved out): credit balance, the credit ledger and starter credits. |


_Keep this file current when you add, move or remove files here._
