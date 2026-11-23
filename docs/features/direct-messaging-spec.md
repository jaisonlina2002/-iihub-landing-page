# Direct messaging (1:1 chat) — specification

Status: **draft for review**, 11 Nov 2026. Replaces the sprint proposal "I2HUB - Direct
Messaging (Chatbox) Module Specification & Plan" and its value-add annex, corrected against
the code in this repo, `docs/engineering-baseline.md` and `docs/legal/india-privacy-baseline.md`.

Scale target (from `AGENTS.md`): 100k+ users, 3k concurrent sessions. Every query, socket
event and job below is judged at that size, not at demo size.

---

## 0. Decisions needed before Phase 1 starts

| # | Decision | Why it blocks | Recommendation |
|---|---|---|---|
| D1 | Do personal DMs ship **alongside** project team chat, or replace it? `MessagesMenu.tsx` cites the master plan (`docs/plans/IIHUB_Development_Project_Plan.md`, not in the repo): chat is Collab-Service **team chat** per project workspace, S9–S10, "not a personal DM inbox". | Product scope and the bar's Messages panel copy | Ship DMs now, and design the message store (§3) so a team room is another `conversation.kind`, not a second system |
| D2 | Who may message an **under-18 or unknown-age** person? (`users.date_of_birth` is nullable; most ages are unknown.) | DPDP s.9 / Rule 10; child safety | Only people they are **connected** to. Unknown age is treated as under 18 |
| D3 | Default for "who can message me" | Spam, minors, privacy by default | Default **connections only**; others can switch to "everyone verified" |
| D4 | What happens to a deleted account's messages in the other person's thread? | Retention rule (AGENTS.md legal rule 4) | Delete the leaver's sent messages; the thread shows "Deleted account". Counsel to confirm |
| D5 | Retention of reports and their message snapshots | IT Rules 2021 grievance handling | 1 year after the report is closed. Counsel to confirm |

"Verified mentor" is dropped from Phase 1: there is no mentor role or verification in the
schema. It comes back as an allowed-sender option once that role exists.

---

## 1. What already exists and is reused

| Piece | Where | Reuse |
|---|---|---|
| Socket.IO server with Redis adapter, origin allowlist, httpOnly-cookie auth, private room per user | `src/notifications/notifications.gateway.ts` | Chat runs on the **same server and adapter**, namespace `/chat`; room `user:<id>` |
| Session check | `SessionService.authenticate` | Handshake auth and periodic re-check (§5.2) |
| Per-user rate limiting (HTTP) | `src/rate-limit/` | REST routes; socket events get their own limiter (§6.3) |
| Block | `user_connections.status = 'blocked'` (one row, requester = blocker) | Pair check must look **both directions** |
| Audit log | `audit_log` | Settings changes, blocks, reports (§7) |
| Email outbox queue | `email_outbox` + worker | Offline message digest email (Phase 2) |
| Notifications | `NotificationsService.write` | Not used for every message; see §5.6 |
| Account deletion | `account-deletion.service.ts` | Extended for chat tables (§8) |
| Bar button | `apps/web/src/components/app/MessagesMenu.tsx` | Becomes the conversation list |
| Socket hook pattern | `apps/web/src/lib/notifications/useNotificationsSocket.ts` | Chat context; one shared socket per tab (§9) |

---

## 2. Roadmap

The positioning: **Messaging on large professional networks is an inbox; i2HUB messaging is where a student's
outreach turns into an outcome** — a mentor session, a team, an internship. Every signature
feature (§12) serves one of three promises: *you will get an answer*, *you are safe here*, and
*the conversation goes somewhere*.

| Phase | Sprint | Ships | Signature features in it (§12) |
|---|---|---|---|
| 1 Foundation | S7 | Schema, `/chat` namespace, REST history, idempotent send, receipt pointers, per-user socket limits, block, **report flow (new)**, messaging settings, retention, load test | S1 Structured requests (backend), S6 Student-safety shield (rules engine) |
| 2 Experience | S8 | Messages panel, up to 3 popups (full screen below 768 px), optimistic send, read receipts, typing, optional presence, browser notification toggle, offline email digest | S1 Request triage UI, S2 Reply-window promise, S3 Context cards, S4 Trust strip |
| 3 Outcomes | S9 | Thread outcomes and next-steps checklist, warm introductions | S5 Next steps, S7 Warm intros, S8 Outcomes |
| 4 Collaboration | S10 (with Collab team chat, D1) | Attachments (needs S3 + real scanner; today `UnavailableMalwareScanner` quarantines everything and storage is local disk, baseline P0-1), code blocks, "start a project from this chat", idea receipts | S9 Idea receipt, S10 Thread → project |
| 5 Later | — | Action cards (scheduling, offers), confidential share mode, on-demand thread summary | §11 |

Success measures (shown on the platform admin dashboard, from counters, never `count(*)`):
**reply rate** of first messages within 7 days (target ≥ 60 % for requests to mentors, vs. a
cold-inbox norm well under that), **requests closed with an answer** (accept or polite
decline, target ≥ 85 %), reports per 1,000 conversations, and conversations that reach an
outcome (§12 S8).

---

## 3. Data model (Phase 1)

Hand-written SQL migration plus `prisma migrate deploy` (baseline rule 11). Ids are
**UUIDv7** (time-ordered, generated in the app) so inserts append to the index instead of
scattering.

```sql
CREATE TABLE conversations (
  id               uuid PRIMARY KEY,
  kind             varchar(12) NOT NULL DEFAULT 'direct',          -- 'direct'; 'team' later (D1)
  user_low_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_high_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  context_type     varchar(20),                                    -- Phase 2 context card: 'post' | ...
  context_id       uuid,
  last_message_id  uuid,
  last_message_at  timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_pair_order CHECK (user_low_id < user_high_id)
);
-- One thread per pair, whichever side starts it. The CHECK is what makes this unique:
-- without it (A,B) and (B,A) are two different rows.
CREATE UNIQUE INDEX conversations_direct_pair
  ON conversations (user_low_id, user_high_id) WHERE kind = 'direct';

CREATE TABLE conversation_participants (
  conversation_id       uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id               uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_message_id  uuid,          -- read receipt pointer
  last_delivered_id     uuid,          -- delivered receipt pointer
  unread_count          integer NOT NULL DEFAULT 0 CHECK (unread_count >= 0),
  cleared_before        timestamptz,   -- "delete chat" for this person only
  hidden                boolean NOT NULL DEFAULT false,  -- hidden from list until a new message
  last_message_at       timestamptz,   -- copied from conversation for the list index
  PRIMARY KEY (conversation_id, user_id)
);
-- Conversation list: newest first, keyset on (last_message_at, conversation_id).
CREATE INDEX conversation_participants_inbox
  ON conversation_participants (user_id, last_message_at DESC, conversation_id DESC)
  WHERE hidden = false;

CREATE TABLE messages (
  id               uuid PRIMARY KEY,                 -- UUIDv7, server-assigned
  conversation_id  uuid NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  client_msg_id    uuid NOT NULL,                    -- generated by the browser per send
  body             varchar(2000) NOT NULL CHECK (length(btrim(body)) > 0),
  deleted_at       timestamptz,                      -- sender "delete for everyone" (Phase 2)
  created_at       timestamptz NOT NULL DEFAULT now()
);
-- Idempotent send: a resend with the same client id returns the first row.
CREATE UNIQUE INDEX messages_sender_client_id ON messages (sender_id, client_msg_id);
-- Thread history, keyset newest first.
CREATE INDEX messages_thread ON messages (conversation_id, created_at DESC, id DESC);

CREATE TABLE message_reports (
  id               uuid PRIMARY KEY,
  reporter_id      uuid REFERENCES users(id) ON DELETE SET NULL,
  reported_user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  conversation_id  uuid REFERENCES conversations(id) ON DELETE SET NULL,
  reason           varchar(30) NOT NULL,     -- spam | harassment | child_safety | ip_theft | other
  note             varchar(500),
  snapshot         jsonb NOT NULL,           -- the reported message(s), copied at report time
  status           varchar(12) NOT NULL DEFAULT 'open',
  created_at       timestamptz NOT NULL DEFAULT now(),
  closed_at        timestamptz
);
CREATE INDEX message_reports_open ON message_reports (created_at) WHERE status = 'open';

-- Per-person setting (D3). Column on users or on notification_preferences' sibling table.
ALTER TABLE users ADD COLUMN dm_policy varchar(12) NOT NULL DEFAULT 'connections'
  CHECK (dm_policy IN ('connections', 'verified'));
ALTER TABLE users ADD COLUMN show_presence boolean NOT NULL DEFAULT false;
```

Changes from the original proposal and why:

| Proposal | Here | Reason |
|---|---|---|
| Unique `(participant_one_id, participant_two_id)` | Sorted pair + CHECK | Otherwise A→B and B→A create two threads |
| `read_at` per message, index on `(recipient_id, read_at IS NULL)` | `last_read_message_id` + `unread_count` per participant | Not a valid index; badge would be `count(*)` on every page (rule 3); opening a thread would rewrite N rows |
| `deleted_by_sender` / `deleted_by_recipient` on every message | `cleared_before` per participant | "Delete chat" becomes one row update, not N |
| `recipient_id` on message | Dropped | Derivable from the conversation; one less column to keep consistent |
| Random UUID PK | UUIDv7 | Index locality on the hottest insert table |

Unread total for the bar badge: `SUM(unread_count)` is still a scan per user, so it is kept
in Redis (`chat:unread:<userId>`), incremented on receive, recomputed on a fresh socket
connection — the same pattern as `NotificationCacheService`.

All writes for one send happen in **one transaction**: insert message (or return the
existing one on `client_msg_id` conflict), update `conversations.last_message_*`, update
both participant rows (`last_message_at`, recipient `unread_count + 1`, `hidden = false`).

---

## 4. Who may message whom (one function)

`canMessage(sender, recipient)` in `src/chat/chat-policy.ts` is the **only** place this
rule lives (same principle as the post-visibility function). It is called on conversation
create, on every send, and on socket room join. Refuse unless all hold:

1. Both accounts exist, are active, and have `email_verified = true`.
2. No `blocked` row between them **in either direction**. A block by the recipient answers
   with the same error as "not allowed", so the block is not revealed.
3. Recipient is under 18 or of unknown age ⇒ sender must be **connected** (D2).
4. Sender is under 18 or of unknown age ⇒ recipient must be connected (no cold outreach
   from children either).
5. Recipient `dm_policy = 'connections'` ⇒ connected. `'verified'` ⇒ any verified adult.
6. An **existing** conversation does not override 1–5: if they block or disconnect later,
   new sends are refused while the history stays readable.

On block: the server emits `chat:revoked` to both users' rooms, the clients close the popup,
and the conversation drops out of the blocker's list.

---

## 5. Real-time protocol

### 5.1 Transport
Namespace `/chat` on the existing Socket.IO server (`path: /socket.io`), same origin
allowlist and cookie auth as `NotificationsGateway`. The Redis adapter already installed
there covers every namespace on that server; verify in the load test (§10).

### 5.2 Authentication for the life of the socket
The access token lives 30 minutes (`DEFAULT_JWT_EXPIRES_IN`). Checking it only at the
handshake lets a socket outlive logout and revocation (rule 8). So:

- Handshake: `SessionService.authenticate` on the cookie, else disconnect.
- Every 5 minutes, and before each `message:send`, re-check the session (cached in Redis
  for ≤ 60 s). On failure emit `auth:expired` and disconnect; the client refreshes its
  session over HTTP and reconnects.
- Sign-out / session revoke publishes `session:revoked:<sessionId>`; every instance
  disconnects that session's sockets.

### 5.3 Events

| Direction | Event | Payload | Notes |
|---|---|---|---|
| C→S | `message:send` | `{ conversationId, clientMsgId, body }` | Ack returns the stored message (or the first one on replay) |
| S→C | `message:new` | message | To both users' rooms, so all tabs sync |
| C→S | `message:read` | `{ conversationId, upToId }` | Moves the pointer forward only; sets `unread_count` to 0 |
| S→C | `receipt` | `{ conversationId, userId, readUpTo?, deliveredUpTo? }` | Ticks |
| C→S | `typing` | `{ conversationId }` | Client sends at most every 3 s; never stored |
| S→C | `typing` | `{ conversationId, userId }` | Client hides after 3 s with no repeat |
| S→C | `chat:revoked` | `{ conversationId }` | Block or policy change |

### 5.4 Delivery guarantee
"Exactly once" cannot be promised over a network. The guarantee is **at least once, with
idempotent writes**: the browser keeps unsent messages (with their `clientMsgId`) in memory
and resends after reconnect; the unique `(sender_id, client_msg_id)` index makes a resend
return the original. The database is written **before** anything is emitted; Redis pub/sub
is only the fan-out, never the record. After a reconnect the client calls
`GET /chat/conversations/:id/messages?after=<lastSeenId>` to fill any gap.

### 5.5 Presence (Phase 2, optional)
Off by default (`show_presence = false`), visible only to connections. Redis key
`presence:<userId>` with a 60 s TTL refreshed by the socket heartbeat. Read on demand for
the conversations on screen; never broadcast to everyone.

### 5.6 Offline recipients
No notification row per message (that would flood `notifications` at chat volume). Instead,
if the recipient has no socket for 15 minutes and unread > 0, one digest email goes through
`email_outbox` — opt-in per the notification settings, own category "Messages".

---

## 6. REST API

All routes signed-in, per-user rate-limit bucket, added to `auth.route-audit.spec.ts`.

| Route | Purpose | Paging |
|---|---|---|
| `GET /chat/conversations?cursor=&limit=` | List, newest first | Keyset on `(last_message_at, id)`, limit ≤ 30 |
| `POST /chat/conversations` `{ userId, context? }` | Find or create the pair's thread (runs `canMessage`) | — |
| `GET /chat/conversations/:id/messages?before=&after=&limit=` | History and gap fill | Keyset on `(created_at, id)`, limit ≤ 50 |
| `POST /chat/conversations/:id/messages` | Send when the socket is down (same idempotent path) | — |
| `POST /chat/conversations/:id/read` `{ upToId }` | Read pointer | — |
| `POST /chat/conversations/:id/clear` | Sets `cleared_before = now()`, hides from list | — |
| `GET /chat/unread-count` | From Redis | — |
| `POST /chat/reports` | Report a conversation/messages | — |
| `PATCH /me/messaging-settings` | `dm_policy`, `show_presence` | — |

Every read checks the caller is a participant; a non-participant gets 404, not 403.

### 6.3 Rate limits (per user, Redis)

| Action | Limit |
|---|---|
| `message:send` (socket and REST share one bucket) | 20 per minute; over the limit ⇒ refused with retry-after, 10 min throttle after 3 breaches in an hour |
| New conversations with people not connected | 10 per day |
| `typing` events | 1 per 2 s per conversation (extra dropped silently) |
| Reports | 20 per day |

---

## 7. Privacy and law (answers to the nine questions in `india-privacy-baseline.md` §3)

1. **Data:** message text, who talked to whom and when, read/delivered pointers, optional
   presence. Needed to deliver messages; nothing is analysed or profiled.
2. **Consent:** sending is the person's own act. Presence and the offline email are optional
   and **off by default**, each its own switch.
3. **Withdraw:** the same Messaging settings card turns presence and email off in one step;
   "clear chat" and block are on every conversation.
4. **Other people's data:** only the counterparty's public name, headline and photo are shown.
   A private profile still shows name only.
5. **Children:** D2 — under-18 / unknown age only with connections; no presence or
   behavioural use of message data for anyone.
6. **Retention:** §8.
7. **Vendors:** none in Phase 1 (email goes through the existing CPaaS processor already on
   record). Phase 3 storage and scanning vendors must be added to the processor list.
8. **Audit rows:** `dm_settings_change`, `chat_clear`, `chat_report`, and the existing
   `connection_block`/`connection_unblock`. No message text in audit rows.
9. **Notice:** the settings card and the first-message composer carry one line on who can
   message you and a link to the Privacy page.

IT Rules 2021: the report flow plus a grievance contact on the Privacy page. Reports are
acknowledged at once and must be resolved within the Rules' timelines (counsel to confirm the
current figures).

---

## 8. Retention and account deletion

| Table | Kept | Account deletion |
|---|---|---|
| `messages` | While the conversation exists. When **both** participants have cleared past a message, a nightly sweep deletes it (batches of 5,000) | The user's **sent** messages deleted (D4); their participant row deleted |
| `conversations` | Until no participant rows remain, then deleted by the sweep | Removed when the other side also leaves or clears |
| `conversation_participants` | Until account deletion | Deleted |
| `message_reports` | 1 year after closing (D5) | Reporter/reported ids set to NULL; snapshot kept for the remaining period |
| Redis presence/unread/typing | TTL ≤ 60 s (presence), rebuilt on connect (unread) | Keys deleted |

Add these rows to the baseline's §8.5 matrix when the migration lands.

---

## 9. Web client (Phase 2)

- `ChatProvider` (React context) in `AppShell.tsx` owns one `/chat` socket per tab, the
  unread total, open popups and the unsent queue. No Zustand dependency is added.
- `MessagesMenu.tsx` becomes the conversation list (cursor-paged, unread per row, badge on
  the bar button from `chat:unread`).
- `ChatPopup.tsx`: up to 3 docked popups; minimise; drag is optional. Below 768 px a
  conversation opens full screen. Opens scrolled to the newest message; loads older ones on
  scroll up (`before=` cursor); keeps position when they arrive.
- Optimistic send: render with "sending", replace on ack, "retry" after 3 failed attempts.
- "Message" button on profile, post card and (later) mentor listing calls
  `POST /chat/conversations`; hidden when `canMessage` would refuse (a lightweight
  `GET /chat/can-message/:userId` answers yes/no only).
- Browser notifications: only after the person turns them on in settings, then the browser
  permission prompt; only when the tab is hidden.
- Message text is rendered as plain text with links detected; no HTML.

---

## 10. Testing and evidence

| Test | Pass criterion |
|---|---|
| Handshake: no cookie, expired token, wrong origin | Disconnected |
| Session revoked while connected | Socket closed within 5 min, immediately on sign-out |
| Resend with same `clientMsgId` (network flap) | One row; ack returns the first message |
| Block in either direction mid-conversation | Next send refused; `chat:revoked` to both |
| Minor / unknown-age cases for D2 | Refused unless connected, both directions |
| Non-participant reads a thread | 404 |
| Rate limits §6.3 | 21st message in a minute refused with retry-after |
| Pair uniqueness under race (A and B start at once) | One conversation |
| Load: 3,000 sockets across **2 API instances**, 20 msg/s sustained 10 min | Zero lost or duplicated messages after gap fill; p95 delivery < 500 ms; Redis memory flat |
| `EXPLAIN (ANALYZE, BUFFERS)` on inbox and thread queries with 1M conversations / 10M messages | Index scans only, no sort node |
| Migration on a copy of staging | No long lock on `users` (new FKs only on the new tables; `ALTER TABLE users ADD COLUMN ... DEFAULT` is metadata-only on PG 16) |

---

## 11. Value-add features — verdict

| Feature | Verdict | Conditions |
|---|---|---|
| Context cards | **Phase 2** | `context_type/context_id` on the conversation; at render time re-check the viewer can still see the item via the post-visibility function, else show "no longer available". Only types that exist today (posts); projects/internships when those modules exist |
| Role-based opening prompts | **Phase 2** | Chips before the first message, chosen from the sender's and recipient's **public** personas; templates only, nothing sent automatically; not shown to or about minors |
| Code blocks / diff view | **Phase 3** | Client-side highlighting, safe rendering; needs a separate longer limit for code (2,000 chars is too short) |
| Action cards (schedule, team invite, offer) | **Later** | Each depends on a module not built (calendar vendor with a processor contract, Collab team records, recruiting). Reserve a `message.kind` + `payload jsonb` now so cards need no schema change |
| Confidential / IP share mode | **Later, with counsel** | Needs attachments first (Phase 3). Per-recipient watermarking is CPU work for a queue, not the request. "Decrypt after acknowledgment" implies encryption the platform does not do — word it as "preview unlocked after acknowledgment". A click-through NDA's enforceability and the recipient's name/ID burned into a file are both counsel questions |

---

## 12. Signature features — what other platforms do not do

Each one is checked against what large professional networks, Discord, Slack, WhatsApp and Unstop/Internshala
messaging offer today. Effort: S ≈ under a week, M ≈ one sprint, L ≈ more than a sprint.

### S1. Structured requests with a guaranteed answer — *"no more ghosting"* (Phase 1–2, M)
**Gap elsewhere:** a cold message on a large professional network sits in "Other" or is silently ignored; the
sender never knows.
**Here:** a first message to someone you are not connected with is a **request**, not a chat:
a purpose (Project review · Technical guidance · Internship enquiry · Collaboration ·
Investment pitch — chosen from both people's public personas), a 300-character ask, and
an optional context card (S3). The recipient triages in one tap:
- **Accept** → the conversation opens.
- **Not now** / **Not a fit** / **Point me elsewhere** → the sender receives a short, kind,
  pre-written reply (the recipient may edit it). No silence.
- No action in 14 days → closed automatically with "No reply this time" so the sender can
  move on.
**Data:** `conversations.state` (`request` | `open` | `declined` | `expired`), `purpose`,
`decline_reason`. Expiry is a nightly batch job, not a per-request timer.
**Law/scale:** declines never reveal anything about the recipient beyond the chosen template;
the 10-per-day new-request cap (§6.3) applies.

### S2. Reply-window promise for mentors and recruiters (Phase 2, S)
**Gap elsewhere:** nobody knows if a busy person will answer this week or never.
**Here:** a mentor (or recruiter/page admin) can set **office hours**: "I reply within 3 days,
up to 10 new requests a week". The request button shows *"Usually replies in ~2 days · 4 of
10 slots left this week"*. When the slots are full the button says *"Opens again Monday"*
instead of letting the request pile up.
**Data:** `messaging_capacity` (user, weekly_slots, reply_days); slot usage is a Redis counter
reset weekly; "usually replies in" is a rolling median kept on `account_stats`, updated by
trigger — never computed on read.
**Law:** shown only if the person turns it on; their own reply speed is their data, visible
only in that badge.

### S3. Context-anchored threads (Phase 2, S)
**Gap elsewhere:** "Hi, about your post…" — and three months later nobody remembers which.
**Here:** starting a chat from a post, project, or (later) an internship pins a live card to
the top of the thread. The card re-checks visibility on every render through the
post-visibility function; a deleted or now-private item shows "no longer available".

### S4. Trust strip in every thread header (Phase 2, S)
**Gap elsewhere:** you see a name and a headline; fake recruiters and impostor "mentors"
look the same as real ones.
**Here:** the header shows only **verified** facts: *Verified student · Final year · <College>*
(from `org_affiliations` and verified institution membership), *Verified organisation
admin · <Company>*, *Connected since Mar 2026*, *3 mutual connections*. Unverified claims are
never shown in the strip.
**Law:** only public profile data (legal rule 4); hidden entirely for a private profile.

### S5. Next steps inside the conversation (Phase 3, M)
**Gap elsewhere:** what was agreed is buried in scrollback.
**Here:** either person can turn a message into a **next step** with an owner and a due date
("Share the prototype link — Riya — Fri"). Steps sit in a strip above the thread, tick off
for both people, and a gentle reminder goes through the existing notification system the day
before. Mentors see all open steps across their mentees in one list.
**Data:** `conversation_steps` (conversation, text ≤ 200, owner_id, due_on, done_at), indexed
`(owner_id, done_at) WHERE done_at IS NULL`; capped at 20 open per conversation.

### S6. Student-safety shield (Phase 1 rules, Phase 2 UI, M)
**Gap elsewhere:** internship-fee scams, "pay to register" offers and off-platform grooming
reach students through DMs on every platform; detection is generic or absent.
**Here:** a **server-side rules engine** (no third-party call, no AI vendor) runs on each new
message in the first days of a conversation between people who are not connected:
- Payment asks ("registration fee", "security deposit", UPI IDs, "pay ₹") in a message from
  an organisation or recruiter account ⇒ the recipient sees *"Genuine internships never ask
  you to pay. Report this?"*
- A phone number, WhatsApp/Telegram link or "move to WhatsApp" sent **to an under-18 or
  unknown-age person** ⇒ held back from delivery and replaced with a notice; the sender is
  told it is blocked for young users.
- Shortened or lookalike links ⇒ shown with the real domain and a warning.
Every hit is a counter plus an anonymised rule id, not a copy of the message. Three hits
across different recipients in a day ⇒ the sender is throttled and queued for admin review.
**Law:** this is safety processing, not profiling; rules are published in the community
guidelines; no message content leaves the platform; nothing is used for advertising.

### S7. Warm introductions through a mutual connection (Phase 3, M)
**Gap elsewhere:** Large professional networks dropped "get introduced"; today you cold-message or ask off-platform.
**Here:** on a profile you are not connected to, **Ask for an intro** shows your mutual
connections. You write one line to the mutual; they can forward it with their own note, or
decline privately. A forwarded intro arrives as a request (S1) marked *"Introduced by
Arjun"*, which skips the weekly slot limit (S2) and starts with the context of both notes.
**Data:** `intro_requests` (requester, via_user, target, note, state, expires 14 days).
**Law:** the target learns nothing until the mutual chooses to forward; a declined intro is
never shown to the target.

### S8. Conversation outcomes (Phase 3, S)
**Gap elsewhere:** chats never end; there is no record that a conversation achieved anything.
**Here:** either person can mark a conversation with an outcome — *Mentorship started ·
Joined a team · Got an internship · Problem solved · Not a fit*. When **both** confirm a
positive outcome, each may (opt-in, off by default) show it on their profile as an
achievement: *"Mentored 12 students on i2HUB"*, *"Found my team on i2HUB"*. This gives
mentors visible credit and gives students social proof.
**Data:** `conversation_outcomes` (conversation, outcome, confirmed_by_both, show_on_profile
per person); counters on `account_stats` by trigger.

### S9. Idea receipt — tamper-evident proof of when an idea was shared (Phase 4, M)
**Gap elsewhere:** students hesitate to share drafts; nothing records who shared what, when.
**Here:** the sender can mark a message or attachment **Sealed**. The server stores a
SHA-256 hash of the exact content and a server timestamp, and both people get a receipt they
can download and verify later (hash + time + both account ids, signed with a platform key).
The recipient sees *"Sealed by the sender on 12 Nov 2026, 14:05 IST"* before opening it.
This is evidence of *when and to whom* something was shared — the copy must not call it a
patent, copyright or legal protection. Lighter and more honest than per-recipient
watermarking (§11), which can follow later.
**Law:** counsel to review the wording of the receipt and its evidential value.

### S10. Turn a conversation into a project (Phase 4, with Collab team chat, M)
**Gap elsewhere:** a promising DM has to be rebuilt by hand in another tool.
**Here:** **Start a project** creates a Collab workspace with both people as members, carries
over the context card and open next steps, and links the DM to the new team room
(`conversation.kind = 'team'`, D1). The DM remains for one-to-one talk.

### Not chosen, and why
- **Paid priority messages (paid-message credits):** large professional networks already sell these, and putting
  money in front of students' access to mentors works against the platform's purpose. If ever
  revisited it is a money path (rule 6) and adults only.
- **AI summaries / AI-drafted replies:** common now on other platforms and needs a vendor
  processor contract, opt-in from **both** participants, and no use for training. Phase 5 at
  the earliest.
- **Disappearing messages:** clashes with report evidence and the student-safety shield.

## 13. Open items not covered here

- Mentor role and verification (needed for a "mentors can message me" option).
- S3-compatible `ObjectStorage` adapter and a real malware scanner (Phase 3).
- Report review screen for platform admins.
- Staging check that WebSocket upgrades on `/chat` pass the proxy (same as M2-6-03C).
