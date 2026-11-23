-- grant-credits.sql - MANUAL credit grant for STAGING / DEVELOPMENT ONLY
--
-- Rule (agreed 30 Oct 2026): manual grants never reach production, and they
-- are always written with reason = 'dev_seed'. The real wallet integration
-- is the only thing that may write 'top_up' rows later. Run this file
-- through psql on the staging VM or the local container:
--
--   docker exec -i i2hub-postgres psql -U $POSTGRES_USER -d $POSTGRES_DB \
--     -v ON_ERROR_STOP=1 -v account_email=the.email@example.com -v amount=10 \
--     -f - < database/ops/grant-credits.sql
--
-- (On the VM read $POSTGRES_USER/$POSTGRES_DB from ~/i2hub-staging/.env.
-- Pass the address WITHOUT its own quotes - psql escapes :variables itself.)
--
-- Fixing a mistake: the credit_ledger is append-only (a database trigger,
-- not this script), so a wrong grant can only be balanced with another
-- 'adjustment' row, never edited away.

-- ---------------------------------------------------------------------------
-- 1. Resolve which account owns the balance, from the person's login email.
--    Same resolution the credit check uses: an individual posts as
--    themselves; an organisation/institution admin posts for the body they
--    administer.
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE _args AS
SELECT :'account_email'::text AS email;

CREATE TEMP TABLE _grant AS
WITH admin AS (
  SELECT user_id,
         CASE LOWER(account_type)
           WHEN 'individual' THEN 'individual'::varchar
           WHEN 'organization' THEN (SELECT 'organization' FROM org_members om
                                     WHERE om.user_id = users.user_id LIMIT 1)
           WHEN 'institution' THEN (SELECT 'institution' FROM institution_members im
                                    WHERE im.user_id = users.user_id LIMIT 1)
         END AS side,
         CASE LOWER(account_type)
           WHEN 'individual' THEN user_id
           WHEN 'organization' THEN (SELECT om.org_id FROM org_members om
                                     WHERE om.user_id = users.user_id LIMIT 1)
           WHEN 'institution' THEN (SELECT im.institution_id FROM institution_members im
                                    WHERE im.user_id = users.user_id LIMIT 1)
         END AS account_id
  FROM users
  WHERE lower(email) = lower(:'account_email')
)
SELECT side, account_id FROM admin WHERE account_id IS NOT NULL;

-- Refuse loudly instead of granting nothing silently.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM _grant) THEN
    RAISE EXCEPTION 'grant refused: no individual balance or org/institution membership found for %',
      (SELECT email FROM _args);
  END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. The one row this script exists for. reason is FIXED to 'dev_seed';
--    the CHECK constraint refuses a non-positive amount for this reason.
-- ---------------------------------------------------------------------------
INSERT INTO credit_ledger (account_type, account_id, amount, reason, created_by)
SELECT side, account_id, :amount::int, 'dev_seed', NULL
FROM _grant
RETURNING id, account_type, account_id, amount, reason;

-- ---------------------------------------------------------------------------
-- 3. The balance the credit check will now answer with.
-- ---------------------------------------------------------------------------
SELECT l.account_type, l.account_id, sum(l.amount) AS balance
FROM credit_ledger l
JOIN _grant g
  ON l.account_type = g.side AND l.account_id = g.account_id
GROUP BY l.account_type, l.account_id;
