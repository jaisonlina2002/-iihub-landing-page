'use client';

/**
 * The dashboard's figure cards, as data.
 *
 * The order and the wording are the contract: six cards, in this order, and a
 * figure the platform cannot produce yet says "Not available" with the honest
 * reason rather than a number. The organisation kind decides only the last
 * card - an institution has Students & mentors instead of the credit balance,
 * because a college's summary is about people, not publishing credits.
 */

import type { OrgDashboard } from '@/features/organization/api/orgProfile';
import type { OrgKind } from '@/features/organization/kind';

export interface SummaryCardSpec {
  key: string;
  label: string;
  value?: number | string;
  help?: string;
  unavailable?: boolean;
}

export function summaryCards({
  kind,
  figures,
  statusLabel,
  verified,
}: {
  kind: OrgKind;
  figures: OrgDashboard;
  statusLabel: string;
  verified: boolean;
}): SummaryCardSpec[] {
  return [
    { key: 'members', label: 'Members', value: figures.members.active, help: 'One admin per organisation today.' },
    { key: 'published', label: 'Published posts', value: figures.posts.published },
    { key: 'drafts', label: 'Drafts', value: figures.posts.drafts },
    { key: 'applications', label: 'Applications', unavailable: true, help: 'Applications are not part of I2HUB yet.' },
    {
      key: 'verification',
      label: 'Verification',
      value: statusLabel,
      help: verified ? 'Work email domain verified.' : 'Domain not verified yet.',
    },
    kind === 'institution'
      ? {
          key: 'students',
          label: 'Students & mentors',
          unavailable: true,
          help: 'Needs students linked to your institute first.',
        }
      : {
          key: 'credits',
          label: 'Credit balance',
          value: figures.credits.balance,
          help: 'Publishing a post uses 1 credit.',
        },
  ];
}
