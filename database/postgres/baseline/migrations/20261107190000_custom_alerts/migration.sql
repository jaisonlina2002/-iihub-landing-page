-- Custom alerts (Sprint 6): rules a person builds, and the anchors a new post is looked up by.

CREATE TABLE "notification_rules" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "bell" BOOLEAN NOT NULL DEFAULT true,
    "email" BOOLEAN NOT NULL DEFAULT false,
    "conditions" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notification_rules_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notification_rules_channel_check" CHECK ("bell" OR "email")
);

CREATE INDEX "notification_rules_user_id_idx" ON "notification_rules"("user_id");

ALTER TABLE "notification_rules" ADD CONSTRAINT "notification_rules_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("user_id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "notification_rule_anchors" (
    "rule_id" UUID NOT NULL,
    "facet" VARCHAR(12) NOT NULL,
    "value" VARCHAR(80) NOT NULL,
    CONSTRAINT "notification_rule_anchors_pkey" PRIMARY KEY ("facet", "value", "rule_id"),
    CONSTRAINT "notification_rule_anchors_facet_check"
        CHECK ("facet" IN ('school', 'org', 'tag', 'keyword', 'skill', 'city', 'role', 'type'))
);

-- The primary key (facet, value, rule_id) is the lookup a new post makes. This one
-- serves deleting or replacing a rule's anchors.
CREATE INDEX "notification_rule_anchors_rule_id_idx" ON "notification_rule_anchors"("rule_id");

ALTER TABLE "notification_rule_anchors" ADD CONSTRAINT "notification_rule_anchors_rule_id_fkey"
    FOREIGN KEY ("rule_id") REFERENCES "notification_rules"("id") ON DELETE CASCADE ON UPDATE CASCADE;
