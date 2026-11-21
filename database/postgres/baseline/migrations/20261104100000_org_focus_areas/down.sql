-- Reverses 20261104100000_org_focus_areas.

ALTER TABLE organizations DROP COLUMN focus_areas;
ALTER TABLE institutions DROP COLUMN focus_areas;
