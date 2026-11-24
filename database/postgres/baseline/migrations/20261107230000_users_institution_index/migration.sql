-- "People you may know" looks up everyone at the viewer's institution; without this
-- index that is a scan of the whole users table.
CREATE INDEX "users_institution_id_idx" ON "users"("institution_id");
