-- Open sign-up with a verified work-email tick.
--
-- Any valid email may now register an individual, organisation or institution
-- account. A person's tick (users.verification_badge, sent to clients as
-- `verified`) means "has proved ownership of an email on a work domain": a
-- domain that is not a free mailbox provider and not a disposable one.
--
--   1) organisations/institutions: the domain is no longer unique and may be
--      empty (a Gmail-registered organisation claims no domain).
--   2) free_email_domains: the free and disposable mailbox domains, one table
--      so the list changes without a deploy.
--   3) user_emails: every email of a person (the sign-in one is primary),
--      with whether and how its ownership was proved.
--   4) users: which email and domain earned the tick, and when.
--
-- Retention: user_emails rows live as long as the account; unverified
-- secondary rows are purged after 7 days (DomainVerificationWorker); account
-- deletion removes every row (AccountDeletionService, and the FK cascade).

-- ---------------------------------------------------------------------------
-- 1) One domain may now belong to several organisations / institutions.
-- ---------------------------------------------------------------------------
ALTER TABLE "organizations" ALTER COLUMN "domain" DROP NOT NULL;

DROP INDEX IF EXISTS "organizations_domain_key";
CREATE INDEX "organizations_domain_idx"
  ON "organizations"(lower("domain"))
  WHERE "deleted_at" IS NULL;

DROP INDEX IF EXISTS "institutions_domain_key";
CREATE INDEX "institutions_domain_idx"
  ON "institutions"(lower("domain"))
  WHERE "deleted_at" IS NULL;

-- ---------------------------------------------------------------------------
-- 2) Free and disposable mailbox domains. A domain matches itself and its
--    sub-domains on label boundaries (mail.gmail.com is free, fakegmail.com
--    is not); the matching lives in one function (email-domains.ts).
-- ---------------------------------------------------------------------------
CREATE TABLE "free_email_domains" (
  "domain"     varchar(253) PRIMARY KEY,
  "kind"       varchar(12)  NOT NULL,
  "created_at" timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "free_email_domains_domain_check"
    CHECK ("domain" = lower("domain") AND "domain" <> '' AND "domain" NOT LIKE '%@%'),
  CONSTRAINT "free_email_domains_kind_check"
    CHECK ("kind" IN ('free', 'disposable'))
);

INSERT INTO "free_email_domains" ("domain", "kind") VALUES
  ('gmail.com', 'free'), ('googlemail.com', 'free'),
  ('yahoo.com', 'free'), ('yahoo.co.in', 'free'), ('yahoo.in', 'free'),
  ('ymail.com', 'free'), ('rocketmail.com', 'free'),
  ('outlook.com', 'free'), ('hotmail.com', 'free'), ('live.com', 'free'), ('msn.com', 'free'),
  ('icloud.com', 'free'), ('me.com', 'free'), ('mac.com', 'free'),
  ('aol.com', 'free'),
  ('proton.me', 'free'), ('protonmail.com', 'free'), ('pm.me', 'free'),
  ('zoho.com', 'free'), ('zohomail.in', 'free'), ('zohomail.com', 'free'),
  ('rediffmail.com', 'free'), ('indiatimes.com', 'free'), ('sancharnet.in', 'free'),
  ('gmx.com', 'free'), ('gmx.de', 'free'), ('mail.com', 'free'),
  ('yandex.com', 'free'), ('fastmail.com', 'free'), ('hushmail.com', 'free'),
  ('tutanota.com', 'free'), ('tuta.io', 'free'),
  ('temp-mail.org', 'disposable'), ('tempmail.com', 'disposable'),
  ('10minutemail.com', 'disposable'), ('guerrillamail.com', 'disposable'),
  ('guerrillamail.net', 'disposable'), ('sharklasers.com', 'disposable'),
  ('mailinator.com', 'disposable'), ('trashmail.com', 'disposable'),
  ('yopmail.com', 'disposable'), ('getnada.com', 'disposable'),
  ('maildrop.cc', 'disposable'), ('dispostable.com', 'disposable'),
  ('throwawaymail.com', 'disposable'), ('fakeinbox.com', 'disposable'),
  ('mintemail.com', 'disposable'), ('mohmal.com', 'disposable'),
  ('emailondeck.com', 'disposable'), ('tempail.com', 'disposable');

-- ---------------------------------------------------------------------------
-- 3) Every email of a person. The primary row mirrors users.email (kept in
--    step by the trigger below); secondary rows are added in Settings.
-- ---------------------------------------------------------------------------
CREATE TABLE "user_emails" (
  "id"                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "user_id"             uuid NOT NULL,
  "email"               varchar(150) NOT NULL,
  "domain"              varchar(253) NOT NULL,
  "is_primary"          boolean NOT NULL DEFAULT false,
  "is_verified"         boolean NOT NULL DEFAULT false,
  "verified_at"         timestamptz,
  "verification_method" varchar(12),
  "created_at"          timestamptz NOT NULL DEFAULT now(),
  "updated_at"          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT "user_emails_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "user_emails_email_check" CHECK ("email" = lower("email") AND "email" LIKE '%_@_%'),
  CONSTRAINT "user_emails_method_check"
    CHECK ("verification_method" IS NULL OR "verification_method" IN ('otp', 'google')),
  CONSTRAINT "user_emails_verified_check"
    CHECK (("is_verified" AND "verified_at" IS NOT NULL) OR (NOT "is_verified"))
);

-- A person lists an address once; a proved address belongs to one person.
CREATE UNIQUE INDEX "user_emails_user_email_key" ON "user_emails"("user_id", "email");
CREATE UNIQUE INDEX "user_emails_verified_email_key" ON "user_emails"("email") WHERE "is_verified";
CREATE UNIQUE INDEX "user_emails_primary_key" ON "user_emails"("user_id") WHERE "is_primary";
-- Re-checking everyone on one domain when the free list changes.
CREATE INDEX "user_emails_verified_domain_idx" ON "user_emails"("domain") WHERE "is_verified";
-- The 7-day purge of addresses never verified.
CREATE INDEX "user_emails_unverified_created_idx" ON "user_emails"("created_at") WHERE NOT "is_verified";

-- The domain part of an address, as the application normalises it.
CREATE FUNCTION "email_domain_of"(addr text) RETURNS text
LANGUAGE sql IMMUTABLE AS $$
  SELECT rtrim(regexp_replace(lower(split_part(addr, '@', 2)), '^www\.', ''), '.')
$$;

-- users.email and users.email_verified are the sign-in address: keep its
-- primary row in step on every insert and change. Rows for other addresses
-- are left alone (a set-primary keeps the old address as a secondary; the
-- account email change removes the old row itself).
CREATE FUNCTION "sync_primary_user_email"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  addr text := lower(trim(NEW."email"));
  method text := CASE WHEN NEW."auth_provider" = 'google' THEN 'google' ELSE 'otp' END;
BEGIN
  IF addr IS NULL OR addr = '' OR position('@' IN addr) = 0 THEN
    RETURN NEW;
  END IF;

  UPDATE "user_emails" SET "is_primary" = false, "updated_at" = now()
   WHERE "user_id" = NEW."user_id" AND "is_primary" AND "email" <> addr;

  INSERT INTO "user_emails"
    ("user_id", "email", "domain", "is_primary", "is_verified", "verified_at", "verification_method")
  VALUES
    (NEW."user_id", addr, "email_domain_of"(addr), true, NEW."email_verified",
     CASE WHEN NEW."email_verified" THEN now() END,
     CASE WHEN NEW."email_verified" THEN method END)
  ON CONFLICT ("user_id", "email") DO UPDATE SET
    "is_primary"          = true,
    "is_verified"         = "user_emails"."is_verified" OR EXCLUDED."is_verified",
    "verified_at"         = COALESCE("user_emails"."verified_at", EXCLUDED."verified_at"),
    "verification_method" = COALESCE("user_emails"."verification_method", EXCLUDED."verification_method"),
    "updated_at"          = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER "users_sync_primary_email"
  AFTER INSERT OR UPDATE OF "email", "email_verified" ON "users"
  FOR EACH ROW EXECUTE FUNCTION "sync_primary_user_email"();

-- Every existing person's sign-in address becomes their primary row.
INSERT INTO "user_emails"
  ("user_id", "email", "domain", "is_primary", "is_verified", "verified_at", "verification_method")
SELECT u."user_id",
       lower(trim(u."email")),
       "email_domain_of"(u."email"),
       true,
       u."email_verified",
       CASE WHEN u."email_verified" THEN u."created_at" END,
       CASE WHEN u."email_verified" THEN CASE WHEN u."auth_provider" = 'google' THEN 'google' ELSE 'otp' END END
FROM "users" u
WHERE u."email" LIKE '%_@_%'
ON CONFLICT DO NOTHING;

-- ---------------------------------------------------------------------------
-- 4) Which email earned the tick. users.verification_badge stays the tick
--    itself (already read by the feed, people, search and the web).
-- ---------------------------------------------------------------------------
ALTER TABLE "users"
  ADD COLUMN "domain_verified_at" timestamptz,
  ADD COLUMN "verified_domain"    varchar(253),
  ADD COLUMN "verified_email_id"  uuid;

ALTER TABLE "users"
  ADD CONSTRAINT "users_verified_email_id_fkey"
  FOREIGN KEY ("verified_email_id") REFERENCES "user_emails"("id")
  ON UPDATE CASCADE ON DELETE SET NULL;

-- Tick holders on a domain that just joined the free list.
CREATE INDEX "users_verified_domain_idx" ON "users"("verified_domain") WHERE "verification_badge";
