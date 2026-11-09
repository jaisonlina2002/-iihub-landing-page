-- New ways to find an alert: the post's own place (city or state) and "organisations I follow".
ALTER TABLE "notification_rule_anchors" DROP CONSTRAINT "notification_rule_anchors_facet_check";
ALTER TABLE "notification_rule_anchors" ADD CONSTRAINT "notification_rule_anchors_facet_check"
  CHECK ("facet" IN ('school', 'org', 'tag', 'keyword', 'skill', 'pcity', 'pstate', 'follow', 'city', 'role', 'type'));
