ALTER TABLE organizations ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE organizations SET updated_at = created_at;
ALTER TABLE institutions ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE institutions SET updated_at = created_at;
