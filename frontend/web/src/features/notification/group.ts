import type { NotificationItem } from '@/features/notification/api/notifications';

/** Three or more matches of one alert in the list are shown as one row. */
export const GROUP_MIN = 3;

export interface NotificationGroup {
  kind: 'group';
  ruleId: string;
  alertName: string;
  /** Every notification in the group, newest first. None is dropped or merged. */
  items: NotificationItem[];
  unread: number;
}

export interface NotificationSingle {
  kind: 'single';
  notification: NotificationItem;
}

export type NotificationRow = NotificationGroup | NotificationSingle;

/**
 * Smart grouping, at the presentation layer only: matches of the same custom alert that are
 * already in the loaded list are drawn as one row ("12 new matches for ..."), at the place of
 * the newest of them. The notifications themselves are untouched: each one is still in the
 * group, still opens its own post, and still counts for the unread number.
 */
export function groupNotifications(items: NotificationItem[], min: number = GROUP_MIN): NotificationRow[] {
  const byRule = new Map<string, NotificationItem[]>();
  for (const item of items) {
    const ruleId = item.type === 'custom_match' ? item.data?.ruleId : undefined;
    if (!ruleId) continue;
    byRule.set(ruleId, [...(byRule.get(ruleId) ?? []), item]);
  }

  const rows: NotificationRow[] = [];
  const done = new Set<string>();
  for (const item of items) {
    const ruleId = item.type === 'custom_match' ? item.data?.ruleId : undefined;
    const members = ruleId ? byRule.get(ruleId) : undefined;
    if (!ruleId || !members || members.length < min) {
      rows.push({ kind: 'single', notification: item });
      continue;
    }
    if (done.has(ruleId)) continue;
    done.add(ruleId);
    rows.push({
      kind: 'group',
      ruleId,
      alertName: item.data?.alertName ?? 'your alert',
      items: members,
      unread: members.filter((m) => !m.isRead).length,
    });
  }
  return rows;
}
