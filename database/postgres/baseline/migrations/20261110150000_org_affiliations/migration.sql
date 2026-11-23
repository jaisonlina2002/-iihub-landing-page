-- People on organisation and institution pages (LinkedIn-style).
--
-- A person links their profile to a page by picking it for an experience
-- (employee) or education (student) entry. The link is self-declared and shows
-- at once; the page's admin can remove a false claim, which also stops the
-- same person re-linking that page by saving their profile again.
--
--   org_affiliations      one row per (page, person): the person's latest
--                         title there and whether it is current. Rebuilt for
--                         a person inside the same transaction as their
--                         profile save. The People tab reads only this table.
--   affiliation_removals  an admin's "this person does not work/study here".
--
-- is_public mirrors users.visibility = 'public' (kept by a trigger), so the
-- People tab never lists a private or custom profile and its keyset index
-- covers only listable rows. Private people are still counted.
-- ---------------------------------------------------------------------------

CREATE TABLE "org_affiliations" (
  "account_type" varchar(20)  NOT NULL,
  "account_id"   uuid         NOT NULL,
  "user_id"      uuid         NOT NULL REFERENCES "users"("user_id") ON UPDATE CASCADE ON DELETE CASCADE,
  "relation"     varchar(10)  NOT NULL,
  "title"        varchar(300),
  "current"      boolean      NOT NULL,
  "start_year"   integer,
  "end_year"     integer,
  "is_public"    boolean      NOT NULL DEFAULT false,
  "created_at"   timestamptz  NOT NULL DEFAULT now(),
  "updated_at"   timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY ("account_type", "account_id", "user_id"),
  CONSTRAINT "org_affiliations_account_type_check" CHECK ("account_type" IN ('organization', 'institution')),
  CONSTRAINT "org_affiliations_relation_check" CHECK ("relation" IN ('employee', 'student'))
);

-- People tab: current people first, then most recently updated; listable rows only.
CREATE INDEX "org_affiliations_people_idx"
  ON "org_affiliations" ("account_type", "account_id", "current" DESC, "updated_at" DESC, "user_id" DESC)
  WHERE "is_public";
-- Admin list: everyone, newest first.
CREATE INDEX "org_affiliations_admin_idx"
  ON "org_affiliations" ("account_type", "account_id", "updated_at" DESC, "user_id" DESC);
-- Rebuilding one person's links, and the visibility sync.
CREATE INDEX "org_affiliations_user_idx" ON "org_affiliations" ("user_id");

CREATE TABLE "affiliation_removals" (
  "account_type" varchar(20) NOT NULL,
  "account_id"   uuid        NOT NULL,
  "user_id"      uuid        NOT NULL REFERENCES "users"("user_id") ON UPDATE CASCADE ON DELETE CASCADE,
  "removed_by"   uuid        REFERENCES "users"("user_id") ON UPDATE CASCADE ON DELETE SET NULL,
  "removed_at"   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("account_type", "account_id", "user_id"),
  CONSTRAINT "affiliation_removals_account_type_check" CHECK ("account_type" IN ('organization', 'institution'))
);
CREATE INDEX "affiliation_removals_user_idx" ON "affiliation_removals" ("user_id");

-- Head counts on the page, without count(*): kept in account_stats.
ALTER TABLE "account_stats"
  ADD COLUMN "people_current" integer NOT NULL DEFAULT 0,
  ADD COLUMN "people_past"    integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION stats_people_add(
  p_type varchar, p_id uuid, d_current integer, d_past integer
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_stats AS s (account_type, account_id, people_current, people_past)
  VALUES (p_type, p_id, GREATEST(d_current, 0), GREATEST(d_past, 0))
  ON CONFLICT (account_type, account_id) DO UPDATE SET
    people_current = GREATEST(s.people_current + d_current, 0),
    people_past    = GREATEST(s.people_past + d_past, 0),
    updated_at     = now();
  -- The live dashboard listens on the same channel as the engagement counters.
  PERFORM pg_notify('account_stats_changed', p_type || ':' || p_id::text);
END $$;

CREATE OR REPLACE FUNCTION trg_org_affiliations_stats() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM stats_people_add(OLD.account_type, OLD.account_id,
      -((OLD.current)::int), -((NOT OLD.current)::int));
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM stats_people_add(NEW.account_type, NEW.account_id,
      (NEW.current)::int, (NOT NEW.current)::int);
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER org_affiliations_stats
  AFTER INSERT OR DELETE OR UPDATE OF "current", "account_type", "account_id" ON "org_affiliations"
  FOR EACH ROW EXECUTE FUNCTION trg_org_affiliations_stats();

-- A person who makes their profile private disappears from every People tab
-- at once (and reappears when they make it public again).
CREATE OR REPLACE FUNCTION trg_users_affiliation_visibility() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.visibility IS DISTINCT FROM OLD.visibility THEN
    UPDATE org_affiliations SET is_public = (NEW.visibility = 'public') WHERE user_id = NEW.user_id;
  END IF;
  RETURN NULL;
END $$;

CREATE TRIGGER users_affiliation_visibility
  AFTER UPDATE OF "visibility" ON "users"
  FOR EACH ROW EXECUTE FUNCTION trg_users_affiliation_visibility();
