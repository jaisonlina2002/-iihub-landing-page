-- M2-4-06 step 1: the real organisation category list.
--
-- The form value is stored verbatim, so this CHECK is the single authority
-- for organizations.org_type:
--   startup | sme | enterprise | government | ngo | incubator | industry_body | other
--
-- 'company' remains valid but is not offered on new sign-ups: rows created
-- before this change were written by the old mapping layer (sme and
-- enterprise both landed on company), so they are kept as they are rather
-- than guessed at.
ALTER TABLE "organizations" DROP CONSTRAINT "organizations_org_type_check";
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_org_type_check"
CHECK (
  "org_type" IN (
    'startup',
    'sme',
    'enterprise',
    'government',
    'ngo',
    'incubator',
    'industry_body',
    'other',
    'company' -- legacy rows only; never returned for a new sign-up
  )
);
