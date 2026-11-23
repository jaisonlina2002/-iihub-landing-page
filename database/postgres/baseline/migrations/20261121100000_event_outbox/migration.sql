-- Events between services (docs/architecture/system-design.md, step 5.0).
--
-- event_outbox: a service writes the event here IN THE SAME TRANSACTION as the
-- change it describes, so an event is never lost and never sent for a change
-- that rolled back. The dispatcher (async container) publishes pending rows
-- to NATS JetStream with the row id as the message id, so a row published
-- twice (a dispatcher died after publishing, before marking) is dropped by
-- JetStream's duplicate window.
--
-- Hot path: the dispatcher's claim query. The partial index holds only
-- pending rows, so it stays small however many events were ever published.
-- Published rows are deleted after 7 days (payloads can name people; the
-- account-deletion duty is met by this short retention).
CREATE TABLE "event_outbox" (
    "id"              UUID         NOT NULL DEFAULT gen_random_uuid(),
    "subject"         VARCHAR(120) NOT NULL,
    "payload"         JSONB        NOT NULL,
    "request_id"      VARCHAR(64),
    "status"          VARCHAR(10)  NOT NULL DEFAULT 'pending',
    "attempts"        SMALLINT     NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ  NOT NULL DEFAULT now(),
    "published_at"    TIMESTAMPTZ,
    "created_at"      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT "event_outbox_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "event_outbox_status_check" CHECK ("status" IN ('pending', 'published', 'failed')),
    CONSTRAINT "event_outbox_subject_check" CHECK ("subject" ~ '^i2hub(\.[a-z][a-z0-9_-]*){3,}\.v[0-9]+$')
);
CREATE INDEX "event_outbox_due_idx" ON "event_outbox" ("next_attempt_at") WHERE "status" = 'pending';
CREATE INDEX "event_outbox_purge_idx" ON "event_outbox" ("created_at") WHERE "status" <> 'pending';

-- processed_events: a consumer records each event id it handled, in the same
-- transaction as its own change, so a redelivered event is applied once.
-- Kept 30 days (longer than any redelivery); purged by created_at.
CREATE TABLE "processed_events" (
    "consumer"     VARCHAR(60) NOT NULL,
    "event_id"     UUID        NOT NULL,
    "processed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "processed_events_pkey" PRIMARY KEY ("consumer", "event_id")
);
CREATE INDEX "processed_events_processed_at_idx" ON "processed_events" ("processed_at");
