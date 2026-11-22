import type { NotificationItem } from '@/features/notification/api/notifications';

import { GROUP_MIN, groupNotifications } from './group';

const match = (id: string, ruleId: string, over: Partial<NotificationItem> = {}): NotificationItem => ({
  id,
  type: 'custom_match',
  title: `Post ${id}`,
  body: null,
  actorId: null,
  entityType: 'post',
  entityId: `p-${id}`,
  isRead: false,
  createdAt: '2026-11-08T10:00:00.000Z',
  data: { ruleId, alertName: `Alert ${ruleId}` },
  ...over,
});
const other = (id: string): NotificationItem => ({ ...match(id, 'x'), type: 'comment', data: null });

describe('groupNotifications', () => {
  it('groups three or more matches of one alert into one row, at the place of the newest', () => {
    const rows = groupNotifications([other('c1'), match('m1', 'r1'), other('c2'), match('m2', 'r1'), match('m3', 'r1')]);
    expect(rows.map((r) => r.kind)).toEqual(['single', 'group', 'single']);
    const group = rows[1]!;
    expect(group.kind === 'group' && group.items.map((i) => i.id)).toEqual(['m1', 'm2', 'm3']);
    expect(group.kind === 'group' && group.alertName).toBe('Alert r1');
  });

  it('never drops or merges a notification: every one is in a single row or in exactly one group', () => {
    const items = [match('a', 'r1'), match('b', 'r1'), match('c', 'r1'), match('d', 'r2'), other('e'), match('f', 'r2')];
    const rows = groupNotifications(items);
    const ids = rows.flatMap((r) => (r.kind === 'group' ? r.items.map((i) => i.id) : [r.notification.id]));
    expect(ids.sort()).toEqual(items.map((i) => i.id).sort());
  });

  it('leaves fewer than three as they are', () => {
    expect(GROUP_MIN).toBe(3);
    const rows = groupNotifications([match('a', 'r1'), match('b', 'r1')]);
    expect(rows.map((r) => r.kind)).toEqual(['single', 'single']);
  });

  it('keeps different alerts apart, and counts unread inside a group', () => {
    const rows = groupNotifications([
      match('a', 'r1', { isRead: true }),
      match('b', 'r1'),
      match('c', 'r1'),
      match('d', 'r2'),
      match('e', 'r2'),
      match('f', 'r2'),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => (r.kind === 'group' ? [r.ruleId, r.unread] : null))).toEqual([
      ['r1', 2],
      ['r2', 3],
    ]);
  });

  it('does not group other kinds of notification, or matches without an alert id', () => {
    const rows = groupNotifications([other('a'), other('b'), other('c'), match('d', 'r1', { data: null }), match('e', 'r1', { data: null }), match('f', 'r1', { data: null })]);
    expect(rows.every((r) => r.kind === 'single')).toBe(true);
  });
});
