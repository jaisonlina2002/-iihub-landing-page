-- People tab privacy (docs/legal/india-privacy-baseline.md, rules 4 and 5).
--
-- A person is listed on a page's People tab only while their profile is public
-- AND they are known to be 18 or older. Under-18s and people whose age is
-- unknown are counted, never listed (DPDP Act s.9; the baseline's "until age
-- is known, do not profile"). Being on a People tab exposes where someone
-- studies or works, so it follows the same adults-only rule as
-- "People you may know".
--
-- listable_from = date_of_birth + 18 years (NULL when unknown), so a person
-- becomes listable on their 18th birthday with no job: the read filters on
-- listable_from <= today.
-- ---------------------------------------------------------------------------

ALTER TABLE "org_affiliations" ADD COLUMN "listable_from" date;

UPDATE "org_affiliations" a
   SET "listable_from" = (u."date_of_birth" + interval '18 years')::date
  FROM "users" u
 WHERE u."user_id" = a."user_id" AND u."date_of_birth" IS NOT NULL;

-- The People tab index covers only rows that can ever be listed.
DROP INDEX IF EXISTS "org_affiliations_people_idx";
CREATE INDEX "org_affiliations_people_idx"
  ON "org_affiliations" ("account_type", "account_id", "current" DESC, "updated_at" DESC, "user_id" DESC)
  WHERE "is_public" AND "listable_from" IS NOT NULL;

-- Keep both mirrors in step with the person's own row.
CREATE OR REPLACE FUNCTION trg_users_affiliation_visibility() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.visibility IS DISTINCT FROM OLD.visibility
     OR NEW.date_of_birth IS DISTINCT FROM OLD.date_of_birth THEN
    UPDATE org_affiliations
       SET is_public = (NEW.visibility = 'public'),
           listable_from = CASE
             WHEN NEW.date_of_birth IS NULL THEN NULL
             ELSE (NEW.date_of_birth + interval '18 years')::date
           END
     WHERE user_id = NEW.user_id;
  END IF;
  RETURN NULL;
END $$;

DROP TRIGGER IF EXISTS users_affiliation_visibility ON "users";
CREATE TRIGGER users_affiliation_visibility
  AFTER UPDATE OF "visibility", "date_of_birth" ON "users"
  FOR EACH ROW EXECUTE FUNCTION trg_users_affiliation_visibility();
