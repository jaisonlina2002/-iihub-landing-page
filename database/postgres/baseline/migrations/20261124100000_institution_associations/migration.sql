-- Institution associations (Institution Workspace step 3).
--
-- A consented relationship between a person and an institution, distinct from
-- the self-declared People links (org_affiliations), which stay as they are.
-- Either side may start it and the other side must agree:
--
--   pending -> active | rejected | withdrawn;  active -> withdrawn
--
-- initiated_by / ended_by say which side started and which side closed it.
-- At most one OPEN row (pending or active) per institution and person; closed
-- rows are kept as history and swept 12 months after they close.
--
-- Counters: account_stats.associations_active / associations_pending, kept by
-- a trigger in the same transaction (AGENTS.md rule 3: no count(*) on a hot
-- path) and announced on account_stats_changed for the live dashboard.
-- ---------------------------------------------------------------------------

CREATE TABLE "institution_associations" (
  "id"                uuid         NOT NULL DEFAULT gen_random_uuid(),
  "institution_id"    uuid         NOT NULL REFERENCES "institutions"("institution_id") ON UPDATE CASCADE ON DELETE CASCADE,
  "user_id"           uuid         NOT NULL REFERENCES "users"("user_id") ON UPDATE CASCADE ON DELETE CASCADE,
  "relationship_type" varchar(20)  NOT NULL,
  "status"            varchar(12)  NOT NULL,
  "initiated_by"      varchar(12)  NOT NULL,
  "ended_by"          varchar(12),
  "decided_at"        timestamptz,
  "ended_at"          timestamptz,
  "created_at"        timestamptz  NOT NULL DEFAULT now(),
  "updated_at"        timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY ("id"),
  CONSTRAINT "institution_associations_type_check" CHECK ("relationship_type" IN
    ('current_student', 'alumni', 'research_scholar', 'faculty', 'visiting_student', 'other')),
  CONSTRAINT "institution_associations_status_check" CHECK ("status" IN ('pending', 'active', 'rejected', 'withdrawn')),
  CONSTRAINT "institution_associations_initiated_by_check" CHECK ("initiated_by" IN ('student', 'institution')),
  CONSTRAINT "institution_associations_ended_by_check" CHECK ("ended_by" IS NULL OR "ended_by" IN ('student', 'institution')),
  -- A closed row says who closed it and when; an open row has neither.
  CONSTRAINT "institution_associations_closed_check" CHECK (
    ("status" IN ('rejected', 'withdrawn')) = ("ended_by" IS NOT NULL AND "ended_at" IS NOT NULL)
  )
);

-- One open association per institution and person (duplicates refused by the database).
CREATE UNIQUE INDEX "institution_associations_open_key"
  ON "institution_associations" ("institution_id", "user_id")
  WHERE "status" IN ('pending', 'active');
-- The institution's directory: by status, newest change first (keyset).
CREATE INDEX "institution_associations_directory_idx"
  ON "institution_associations" ("institution_id", "status", "updated_at" DESC, "id" DESC);
-- The directory filtered by relationship type.
CREATE INDEX "institution_associations_directory_type_idx"
  ON "institution_associations" ("institution_id", "status", "relationship_type", "updated_at" DESC, "id" DESC);
-- A person's own list ("My institutions").
CREATE INDEX "institution_associations_user_id_updated_at_id_idx"
  ON "institution_associations" ("user_id", "updated_at" DESC, "id" DESC);
-- The retention sweep: closed rows by age.
CREATE INDEX "institution_associations_closed_idx"
  ON "institution_associations" ("ended_at")
  WHERE "status" IN ('rejected', 'withdrawn');

-- Counters ------------------------------------------------------------------

ALTER TABLE "account_stats"
  ADD COLUMN "associations_active"  integer NOT NULL DEFAULT 0,
  ADD COLUMN "associations_pending" integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION stats_associations_add(
  p_id uuid, d_active integer, d_pending integer
) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_stats AS s (account_type, account_id, associations_active, associations_pending)
  VALUES ('institution', p_id, GREATEST(d_active, 0), GREATEST(d_pending, 0))
  ON CONFLICT (account_type, account_id) DO UPDATE SET
    associations_active  = GREATEST(s.associations_active + d_active, 0),
    associations_pending = GREATEST(s.associations_pending + d_pending, 0),
    updated_at           = now();
  PERFORM pg_notify('account_stats_changed', 'institution:' || p_id::text);
END $$;

CREATE OR REPLACE FUNCTION trg_institution_associations_stats() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  old_active  integer := 0;
  new_active  integer := 0;
  old_pending integer := 0;
  new_pending integer := 0;
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    old_active  := (OLD.status = 'active')::int;
    old_pending := (OLD.status = 'pending')::int;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    new_active  := (NEW.status = 'active')::int;
    new_pending := (NEW.status = 'pending')::int;
  END IF;
  IF new_active - old_active = 0 AND new_pending - old_pending = 0 THEN
    RETURN NULL;
  END IF;
  PERFORM stats_associations_add(
    COALESCE(NEW.institution_id, OLD.institution_id),
    new_active - old_active,
    new_pending - old_pending
  );
  RETURN NULL;
END $$;

CREATE TRIGGER "institution_associations_stats"
  AFTER INSERT OR UPDATE OF "status" OR DELETE ON "institution_associations"
  FOR EACH ROW EXECUTE FUNCTION trg_institution_associations_stats();
