-- Profile setup, step 3: who can see a profile, and hiding contact details.
--
-- Visibility used to be public | college_only | restricted. It is now:
--   public  - everyone on the platform
--   private - only the person
--   custom  - only the groups and people they pick: their college, workplace
--             or school (visibility_audience) and named users (visibility_people)
--
-- Old rows keep their meaning: college_only becomes a custom audience of
-- "college", and restricted becomes private.
ALTER TABLE "users" DROP CONSTRAINT "users_visibility_check";

ALTER TABLE "users"
  ADD COLUMN "visibility_audience" text[]  NOT NULL DEFAULT '{}',
  ADD COLUMN "visibility_people"   text[]  NOT NULL DEFAULT '{}',
  ADD COLUMN "hide_contact_info"   boolean NOT NULL DEFAULT true;

UPDATE "users"
SET "visibility" = 'custom', "visibility_audience" = ARRAY['college']
WHERE "visibility" = 'college_only';

UPDATE "users" SET "visibility" = 'private' WHERE "visibility" = 'restricted';

ALTER TABLE "users"
  ADD CONSTRAINT "users_visibility_check"
    CHECK ("visibility" IN ('public', 'private', 'custom')),
  ADD CONSTRAINT "users_visibility_audience_check"
    CHECK ("visibility_audience" <@ ARRAY['college', 'work', 'school']::text[]),
  ADD CONSTRAINT "users_visibility_people_size_check"
    CHECK (cardinality("visibility_people") <= 25);
