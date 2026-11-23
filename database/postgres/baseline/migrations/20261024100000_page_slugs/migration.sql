-- Organisation and institution pages get a public link (/company/<slug>,
-- /institution/<slug>). New sign-ups get their slug at registration; this
-- fills in the rows created before that.
--
-- The slug is the name in lower case with hyphens, plus the first 6
-- characters of the id so two organisations with the same name cannot collide.
-- An admin-facing rename can come later; these are only the starting links.
UPDATE "organizations"
SET "slug" = left(
      trim(both '-' from regexp_replace(lower("legal_name"), '[^a-z0-9]+', '-', 'g')),
      50
    ) || '-' || left("id"::text, 6)
WHERE "slug" IS NULL;

UPDATE "institutions"
SET "slug" = left(
      trim(both '-' from regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g')),
      50
    ) || '-' || left("institution_id"::text, 6)
WHERE "slug" IS NULL;
