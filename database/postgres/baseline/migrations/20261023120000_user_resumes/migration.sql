-- Profile setup: keep the resume a person uploads. One row per user; a new
-- upload replaces it, and it is deleted with the account.
CREATE TABLE "user_resumes" (
  "user_id"      uuid         NOT NULL,
  "file_name"    varchar(255) NOT NULL,
  "content_type" varchar(100) NOT NULL,
  "size_bytes"   integer      NOT NULL,
  "content"      bytea        NOT NULL,
  "uploaded_at"  timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "user_resumes_pkey" PRIMARY KEY ("user_id"),
  CONSTRAINT "user_resumes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_resumes_size_check" CHECK ("size_bytes" BETWEEN 1 AND 5242880)
);
