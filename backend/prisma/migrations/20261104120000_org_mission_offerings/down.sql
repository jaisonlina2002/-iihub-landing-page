-- Reverses 20261104120000_org_mission_offerings.

ALTER TABLE organizations DROP COLUMN mission, DROP COLUMN offerings;
ALTER TABLE organizations ADD COLUMN focus_areas TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE institutions DROP COLUMN mission, DROP COLUMN offerings;
ALTER TABLE institutions ADD COLUMN focus_areas TEXT[] NOT NULL DEFAULT '{}';
