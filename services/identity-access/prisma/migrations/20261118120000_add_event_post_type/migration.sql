-- Add the "Event" post type under Ventures & Innovation (Master Development
-- Document 3.1.2). Event sits with startup_idea, startup_venture and
-- problem_statement; its type-specific fields live in posts.details (JSON),
-- so only the post_type CHECK needs widening here.
--
-- Hand-written and applied with `prisma migrate deploy`, never `migrate dev`.
-- Dropping and re-adding the CHECK takes an ACCESS EXCLUSIVE lock on `posts`
-- for a moment; this is a fast metadata-only change on a small catalog table.
ALTER TABLE "posts" DROP CONSTRAINT "posts_post_type_check";

ALTER TABLE "posts" ADD CONSTRAINT "posts_post_type_check" CHECK ("post_type" IN (
  'ug_stem_project', 'pg_project', 'thesis', 'research_paper',
  'startup_idea', 'startup_venture', 'problem_statement', 'event',
  'internship_opening', 'job_opening', 'freelance_gig', 'mentor_opportunity',
  'hackathon', 'challenge_competition', 'funding_opportunity', 'lab_resource'
));
