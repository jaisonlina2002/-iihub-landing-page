-- Institution announcements (Institution Workspace step 4).
--
-- 1. A 16th post type, 'announcement', for institutions (the service refuses it
--    from any other account). Posts stay public: who can SEE a post is unchanged.
-- 2. "Notify my students": when an institution publishes with this option, the
--    publish transaction enqueues one institution_fanout_jobs row; a worker
--    notifies the institution's confirmed associations (all of them, or only
--    the chosen relationship types) in chunks, with a lease and retries, the
--    same design as org_fanout_jobs. One notification per person and post.
-- ---------------------------------------------------------------------------

ALTER TABLE "posts" DROP CONSTRAINT "posts_post_type_check";
ALTER TABLE "posts" ADD CONSTRAINT "posts_post_type_check" CHECK ("post_type" IN (
    'ug_stem_project', 'pg_project', 'thesis', 'research_paper',
    'startup_idea', 'startup_venture', 'problem_statement', 'event',
    'internship_opening', 'job_opening', 'freelance_gig', 'mentor_opportunity',
    'hackathon', 'challenge_competition', 'funding_opportunity', 'lab_resource',
    'announcement'
  ));

CREATE TABLE "institution_fanout_jobs" (
  "post_id"         uuid         NOT NULL REFERENCES "posts"("id") ON UPDATE CASCADE ON DELETE CASCADE,
  "institution_id"  uuid         NOT NULL,
  "author_id"       uuid         NOT NULL,
  -- NULL: every confirmed association; otherwise only these relationship types.
  "types"           varchar(20)[],
  "status"          varchar(10)  NOT NULL DEFAULT 'pending',
  "attempts"        smallint     NOT NULL DEFAULT 0,
  "next_attempt_at" timestamptz  NOT NULL DEFAULT now(),
  -- Keyset over institution_associations.id: the last association handled.
  "cursor"          uuid         NOT NULL DEFAULT '00000000-0000-0000-0000-000000000000',
  "written"         integer      NOT NULL DEFAULT 0,
  "created_at"      timestamptz  NOT NULL DEFAULT now(),
  PRIMARY KEY ("post_id"),
  CONSTRAINT "institution_fanout_jobs_status_check" CHECK ("status" IN ('pending', 'done', 'failed'))
);
-- The worker's claim: due pending jobs.
CREATE INDEX "institution_fanout_jobs_due_idx"
  ON "institution_fanout_jobs" ("next_attempt_at") WHERE "status" = 'pending';
-- The weekly purge of finished jobs.
CREATE INDEX "institution_fanout_jobs_created_at_idx" ON "institution_fanout_jobs" ("created_at");

-- The fan-out reads an institution's confirmed associations in id order.
CREATE INDEX "institution_associations_active_fanout_idx"
  ON "institution_associations" ("institution_id", "id") WHERE "status" = 'active';
