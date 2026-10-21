-- Down: back to the previous five values
-- (company | startup | ngo | other | incubator).
--
-- Categories that only exist after the up migration fold into the value the
-- old mapping layer would have produced: sme/enterprise -> company,
-- government -> other. industry_body has no old equivalent and goes to other.
UPDATE "organizations" SET "org_type" = 'company' WHERE "org_type" IN ('sme', 'enterprise');
UPDATE "organizations" SET "org_type" = 'other' WHERE "org_type" = 'government';
UPDATE "organizations" SET "org_type" = 'other' WHERE "org_type" = 'industry_body';

ALTER TABLE "organizations" DROP CONSTRAINT "organizations_org_type_check";
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_org_type_check"
CHECK (
  "org_type" IN ('company', 'startup', 'ngo', 'other', 'incubator')
);
