-- "How do you know them?" on a connection request.
-- kind: work | college | school | i2hub | other. place_id / place_name come from
-- the SENDER's own education or work entry (never from the receiver's profile).
-- other: the sender's own words when kind = 'other'.
-- Only the receiver sees it, and it is cleared when the request is answered,
-- withdrawn or replaced, so it is kept only while the request is open.
ALTER TABLE "user_connections"
  ADD COLUMN "how_met_kind" VARCHAR(12),
  ADD COLUMN "how_met_place_id" UUID,
  ADD COLUMN "how_met_place_name" VARCHAR(200),
  ADD COLUMN "how_met_other" VARCHAR(100);
