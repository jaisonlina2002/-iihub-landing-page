-- Focus areas for organisation and institute pages: the short topics the page
-- is about (for example "Robotics", "AgriTech"), the counterpart of a person's
-- skills. Up to 10 short entries; the API normalises and limits them, so the
-- column is a plain list that defaults to empty.

ALTER TABLE organizations ADD COLUMN focus_areas TEXT[] NOT NULL DEFAULT '{}';
ALTER TABLE institutions ADD COLUMN focus_areas TEXT[] NOT NULL DEFAULT '{}';
