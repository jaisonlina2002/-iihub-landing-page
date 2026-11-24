CREATE TABLE "search_index_dlq" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "subject" VARCHAR(120) NOT NULL,
  "payload" JSONB NOT NULL,
  "error" TEXT NOT NULL,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
  "first_failed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "last_failed_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "next_retry_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "replayed_at" TIMESTAMPTZ,
  "last_replay_error" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT "search_index_dlq_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "search_index_dlq_status_next_retry_at_idx" ON "search_index_dlq"("status", "next_retry_at");
CREATE INDEX "search_index_dlq_created_at_idx" ON "search_index_dlq"("created_at");