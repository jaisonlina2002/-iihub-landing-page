-- Logo and cover banner for organisation and institute pages.
--
-- The profile setup lets the admin upload a logo and a cover. Like a person's
-- avatar and cover, each is a small image the browser has already resized and
-- encoded (a PNG/JPEG/WebP data URL), so the column has to be TEXT: the old
-- VARCHAR(500) logo_url could only ever hold a link. The size limit is enforced
-- by the API (see organisation.constants.ts), not the column.

ALTER TABLE organizations ALTER COLUMN logo_url TYPE TEXT;
ALTER TABLE organizations ADD COLUMN cover_url TEXT;

ALTER TABLE institutions ALTER COLUMN logo_url TYPE TEXT;
ALTER TABLE institutions ADD COLUMN cover_url TEXT;
