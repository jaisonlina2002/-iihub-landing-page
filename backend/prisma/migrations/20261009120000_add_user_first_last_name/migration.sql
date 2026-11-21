-- Sign-up collects a single "Full name" field, but the OTP email greeting
-- must show only the first name (user decision 2026-10-09: split on save,
-- greet with first name). full_name keeps the value as typed; first_name /
-- last_name are derived from it.
ALTER TABLE "users" ADD COLUMN "first_name" VARCHAR(75);
ALTER TABLE "users" ADD COLUMN "last_name" VARCHAR(75);

-- Backfill every existing row: first whitespace-delimited token -> first_name,
-- everything after it -> last_name (NULL for single-word names).
UPDATE "users"
SET "first_name" = regexp_replace("full_name", '\s+.*$', ''),
    "last_name" = nullif(regexp_replace("full_name", '^\S+\s*', ''), '');

ALTER TABLE "users" ALTER COLUMN "first_name" SET NOT NULL;
