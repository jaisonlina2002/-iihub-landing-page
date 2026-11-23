-- Post pictures (docs/architecture/media): at most 5 per post, in order, each
-- an uploaded image (scanned, re-encoded, metadata stripped) with an optional
-- caption. Alt text lives on media_assets.alt_text.
--
-- Retention: rows go with the post (ON DELETE CASCADE). The media worker
-- releases a post image that no live post uses any more (deleted post,
-- replaced or never attached) and then purges its files.
CREATE TABLE "post_images" (
  "post_id"  UUID         NOT NULL,
  "position" SMALLINT     NOT NULL,
  "asset_id" UUID         NOT NULL,
  "caption"  VARCHAR(200),
  CONSTRAINT "post_images_pkey" PRIMARY KEY ("post_id", "position"),
  CONSTRAINT "post_images_asset_id_key" UNIQUE ("asset_id"),
  CONSTRAINT "post_images_position_check" CHECK ("position" BETWEEN 0 AND 4),
  CONSTRAINT "post_images_post_id_fkey" FOREIGN KEY ("post_id")
    REFERENCES "posts" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "post_images_asset_id_fkey" FOREIGN KEY ("asset_id")
    REFERENCES "media_assets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- The worker's search for post images nobody uses: only ready post images,
-- oldest first, so the index stays small.
CREATE INDEX "media_assets_post_image_unused_idx" ON "media_assets" ("processed_at")
  WHERE "purpose" = 'post-image' AND "status" = 'ready';
