import type { OrgActivity, OrgKind } from '@/features/organization/api/orgProfile';

/**
 * How an organisation's review status and its history read on the
 * organisation workspace pages (dashboard, verification). One place, so the
 * wording and colours never drift apart between pages.
 */
export const ORG_STATUS: Record<string, { label: string; tone: string; dot: string; help: string }> = {
  approved: {
    label: 'Approved',
    tone: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    dot: 'bg-emerald-500',
    help: 'Your page is live for everyone signed in to I2HUB.',
  },
  pending_approval: {
    label: 'Waiting for approval',
    tone: 'bg-amber-50 text-amber-900 ring-amber-200',
    dot: 'bg-amber-500',
    help: 'The platform team is reviewing your organisation. You can keep editing your page.',
  },
  rejected: {
    label: 'Not approved',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation was not approved.',
  },
  suspended: {
    label: 'Suspended',
    tone: 'bg-rose-50 text-rose-800 ring-rose-200',
    dot: 'bg-rose-500',
    help: 'Your organisation is suspended.',
  },
};

export const orgStatus = (status: string) => ORG_STATUS[status] ?? ORG_STATUS.pending_approval;

/** One history / activity item as a sentence (post_published is linked by the caller). */
export function activityText(item: Pick<OrgActivity, 'kind'>, kind: OrgKind): string {
  const noun = kind === 'institution' ? 'Institution' : 'Organisation';
  switch (item.kind) {
    case 'registered':
      return `${noun} registered on I2HUB`;
    case 'domain_verified':
      return 'Work email domain verified';
    case 'approved':
      return 'Approved by the I2HUB team';
    case 'reinstated':
      return 'Reinstated by the I2HUB team';
    case 'rejected':
      return 'Not approved by the I2HUB team';
    case 'suspended':
      return 'Suspended by the I2HUB team';
    default:
      return 'Post published';
  }
}

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
