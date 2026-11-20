-- Reverts 20261026100000_post_module. Drops the credit ledger and every post,
-- so use it on a development database only.
DROP VIEW IF EXISTS "credit_balances";
DROP TRIGGER IF EXISTS "credit_ledger_publish_guard" ON "credit_ledger";
DROP TRIGGER IF EXISTS "credit_ledger_append_only" ON "credit_ledger";
DROP FUNCTION IF EXISTS check_credit_ledger_publish();
DROP FUNCTION IF EXISTS forbid_credit_ledger_mutation();
DROP TABLE IF EXISTS "credit_ledger";
DROP TABLE IF EXISTS "post_attachments";
DROP TABLE IF EXISTS "posts";
