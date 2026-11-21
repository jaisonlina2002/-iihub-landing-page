-- Media storage (docs/architecture/media/02-storage-infrastructure-cost.md).
-- One row per uploaded image. The bytes are in the media store, never here.
--
-- Retention: kept while the profile photo, cover, logo or post uses it.
-- Replacing or removing it marks the row 'deleted'; deleting the owner's
-- account sets owner_user_id NULL. The media worker removes the files of both
-- and then the row, so account deletion reaches the stored files.
CREATE TABLE "media_assets" (
  "id"            UUID         NOT NULL,
  "owner_user_id" UUID,
  "purpose"       VARCHAR(20)  NOT NULL,
  "status"        VARCHAR(10)  NOT NULL DEFAULT 'pending',
  "version"       INTEGER      NOT NULL DEFAULT 1,
  "width"         INTEGER,
  "height"        INTEGER,
  "widths"        INTEGER[]    NOT NULL DEFAULT '{}',
  "alt_text"      VARCHAR(250),
  "crop"          JSONB,
  "source_bytes"  INTEGER      NOT NULL,
  "reject_reason" VARCHAR(30),
  "attempts"      INTEGER      NOT NULL DEFAULT 0,
  "locked_until"  TIMESTAMPTZ,
  "created_at"    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  "processed_at"  TIMESTAMPTZ,
  "deleted_at"    TIMESTAMPTZ,
  CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "media_assets_owner_user_id_fkey" FOREIGN KEY ("owner_user_id")
    REFERENCES "users" ("user_id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "media_assets_purpose_check" CHECK ("purpose" IN
    ('avatar', 'cover', 'org-logo', 'org-cover', 'inst-logo', 'inst-cover', 'post-image')),
  CONSTRAINT "media_assets_status_check" CHECK ("status" IN ('pending', 'ready', 'rejected', 'deleted')),
  CONSTRAINT "media_assets_version_check" CHECK ("version" >= 1),
  CONSTRAINT "media_assets_source_bytes_check" CHECK ("source_bytes" > 0 AND "source_bytes" <= 20971520)
);

-- The owner's assets (ownership checks, account deletion).
CREATE INDEX "media_assets_owner_user_id_idx" ON "media_assets" ("owner_user_id");

-- The worker's queue: only rows that still need work are indexed, so the
-- index stays small however many ready images exist.
CREATE INDEX "media_assets_work_idx" ON "media_assets" ("created_at")
  WHERE "status" IN ('pending', 'deleted', 'rejected') OR "owner_user_id" IS NULL;
