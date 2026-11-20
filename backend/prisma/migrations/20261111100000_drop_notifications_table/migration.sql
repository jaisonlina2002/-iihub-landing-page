-- M2-6-21: notifications are stored in MongoDB (collection "notifications"),
-- as the database schema reference says. Every row of this table was copied
-- there by the API at start-up on 2026-11-11 (verified: local 13/13, staging
-- 14/14 with the same read counts), so the PostgreSQL table is no longer read
-- or written. Its indexes and foreign keys go with it.
DROP TABLE IF EXISTS "notifications";
