-- The picture across the top of a person's profile card: a preset (such as
-- "preset:ocean") or a small resized image kept as a data URL, like the avatar.
-- Empty means the default. The size cap is a backstop; the API enforces its own.
ALTER TABLE "users" ADD COLUMN "cover_url" TEXT;
ALTER TABLE "users" ADD CONSTRAINT "users_cover_url_size" CHECK ("cover_url" IS NULL OR length("cover_url") <= 300000);
