-- One current logo per organisation or institution account. Files live in
-- object storage (quarantine/clean/infected); the area IS the scan state.
-- Nothing is served until a malware scan reports clean (none exists yet,
-- so today's rows always stay in quarantine).
-- ---------------------------------------------------------------------------

CREATE TABLE "org_logos" (
  "id"            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "account_type"  varchar(20)  NOT NULL,
  "account_id"    uuid         NOT NULL,
  "storage_ref"   varchar(500) NOT NULL,
  "file_name"     varchar(255) NOT NULL,
  "content_type"  varchar(100) NOT NULL,
  "size_bytes"    integer      NOT NULL,
  "uploaded_by"   uuid         NOT NULL,
  "created_at"    timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "org_logos_account_type_check"
    CHECK ("account_type" IN ('organization', 'institution')),
  CONSTRAINT "org_logos_uploaded_by_fkey"
    FOREIGN KEY ("uploaded_by") REFERENCES "users"("user_id")
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT "org_logos_storage_ref_key" UNIQUE ("storage_ref")
);

-- One logo per account: the constraint is also the lookup index.
CREATE UNIQUE INDEX "org_logos_account_type_account_id_key"
  ON "org_logos"("account_type", "account_id");
