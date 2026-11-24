-- Reverses 20261104000000_org_logo_cover. Any logo longer than 500 characters
-- (every uploaded one) is cleared first, because the old column cannot hold it.

UPDATE organizations SET logo_url = NULL WHERE char_length(logo_url) > 500;
UPDATE institutions SET logo_url = NULL WHERE char_length(logo_url) > 500;

ALTER TABLE organizations DROP COLUMN cover_url;
ALTER TABLE organizations ALTER COLUMN logo_url TYPE VARCHAR(500);

ALTER TABLE institutions DROP COLUMN cover_url;
ALTER TABLE institutions ALTER COLUMN logo_url TYPE VARCHAR(500);
