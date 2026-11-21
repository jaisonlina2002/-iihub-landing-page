-- Retention sweep (delete older than 60 days) scans by age across all users;
-- the per-user indexes cannot serve it.
CREATE INDEX "notifications_created_at_idx" ON "notifications"("created_at");
