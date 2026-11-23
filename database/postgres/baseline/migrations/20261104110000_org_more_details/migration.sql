-- More details and links for organisation and institute pages.
--
-- Both kinds: a PIN code, a contact phone (10 digits, India), three social
-- links and one "apply" link (careers for a company, admissions for an
-- institute). Companies also say how they are funded and how they earn;
-- institutes say which university they are affiliated to. Every column is
-- optional and short; the API validates the formats and the two pick lists.

ALTER TABLE organizations
  ADD COLUMN pincode         VARCHAR(6),
  ADD COLUMN contact_phone   VARCHAR(10),
  ADD COLUMN twitter_url     VARCHAR(255),
  ADD COLUMN instagram_url   VARCHAR(255),
  ADD COLUMN youtube_url     VARCHAR(255),
  ADD COLUMN apply_url       VARCHAR(255),
  ADD COLUMN funding_stage   VARCHAR(30),
  ADD COLUMN business_model  VARCHAR(30);

ALTER TABLE institutions
  ADD COLUMN pincode         VARCHAR(6),
  ADD COLUMN contact_phone   VARCHAR(10),
  ADD COLUMN twitter_url     VARCHAR(255),
  ADD COLUMN instagram_url   VARCHAR(255),
  ADD COLUMN youtube_url     VARCHAR(255),
  ADD COLUMN apply_url       VARCHAR(255),
  ADD COLUMN affiliation     VARCHAR(150);
