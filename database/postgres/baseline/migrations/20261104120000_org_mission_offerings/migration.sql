-- Replaces the short "focus areas" list with two written fields on the About
-- step of an organisation or institute page:
--   mission    - one short statement of why it exists (500 characters)
--   offerings  - products and services for a company, programmes and courses
--                for an institute (1,000 characters)
-- The focus-areas column was only ever filled in development.

ALTER TABLE organizations DROP COLUMN focus_areas;
ALTER TABLE organizations ADD COLUMN mission VARCHAR(500), ADD COLUMN offerings VARCHAR(1000);

ALTER TABLE institutions DROP COLUMN focus_areas;
ALTER TABLE institutions ADD COLUMN mission VARCHAR(500), ADD COLUMN offerings VARCHAR(1000);
