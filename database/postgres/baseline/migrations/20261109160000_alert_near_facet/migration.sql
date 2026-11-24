-- B.3: radius ('near') anchor facet.
ALTER TABLE notification_rule_anchors DROP CONSTRAINT IF EXISTS notification_rule_anchors_facet_check;
ALTER TABLE notification_rule_anchors ADD CONSTRAINT notification_rule_anchors_facet_check
  CHECK (facet IN ('school','org','tag','keyword','skill','pcity','pstate','follow','city','role','type','near'));
