-- Reverses 20261104110000_org_more_details.

ALTER TABLE organizations
  DROP COLUMN pincode,
  DROP COLUMN contact_phone,
  DROP COLUMN twitter_url,
  DROP COLUMN instagram_url,
  DROP COLUMN youtube_url,
  DROP COLUMN apply_url,
  DROP COLUMN funding_stage,
  DROP COLUMN business_model;

ALTER TABLE institutions
  DROP COLUMN pincode,
  DROP COLUMN contact_phone,
  DROP COLUMN twitter_url,
  DROP COLUMN instagram_url,
  DROP COLUMN youtube_url,
  DROP COLUMN apply_url,
  DROP COLUMN affiliation;
