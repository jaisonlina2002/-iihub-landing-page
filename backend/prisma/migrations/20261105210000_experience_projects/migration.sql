-- Add the projects JSONB column to user_employment (nested resume projects).
ALTER TABLE "user_employment" ADD COLUMN "projects" JSONB;
