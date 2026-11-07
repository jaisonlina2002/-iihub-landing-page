-- Connections (person to person) and follows (person to organisation) - Sprint 6.

CREATE TABLE "user_connections" (
    "id" UUID NOT NULL,
    "requester_id" UUID NOT NULL,
    "addressee_id" UUID NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'pending',
    "source" VARCHAR(20) NOT NULL DEFAULT 'profile',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_connections_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "user_connections_no_self_check" CHECK ("requester_id" <> "addressee_id"),
    CONSTRAINT "user_connections_status_check" CHECK ("status" IN ('pending', 'accepted', 'declined', 'blocked'))
);

CREATE UNIQUE INDEX "user_connections_requester_id_addressee_id_key" ON "user_connections"("requester_id", "addressee_id");
CREATE INDEX "user_connections_requester_id_status_idx" ON "user_connections"("requester_id", "status");
CREATE INDEX "user_connections_addressee_id_status_idx" ON "user_connections"("addressee_id", "status");
-- One row per pair whichever way round it was asked: two people requesting each
-- other at the same moment cannot both win.
CREATE UNIQUE INDEX "user_connections_pair_key"
    ON "user_connections" (LEAST("requester_id", "addressee_id"), GREATEST("requester_id", "addressee_id"));

ALTER TABLE "user_connections" ADD CONSTRAINT "user_connections_requester_id_fkey"
    FOREIGN KEY ("requester_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_connections" ADD CONSTRAINT "user_connections_addressee_id_fkey"
    FOREIGN KEY ("addressee_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "org_follows" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "org_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "org_follows_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "org_follows_user_id_org_id_key" ON "org_follows"("user_id", "org_id");
CREATE INDEX "org_follows_org_id_idx" ON "org_follows"("org_id");

ALTER TABLE "org_follows" ADD CONSTRAINT "org_follows_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "org_follows" ADD CONSTRAINT "org_follows_org_id_fkey"
    FOREIGN KEY ("org_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
