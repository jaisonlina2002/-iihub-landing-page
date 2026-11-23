'use client';

import OrgPostList from '@/features/organization/components/OrgPostList';

/** The organisation's drafts (GET /api/posts/drafts). Read-only for now. */
export default function OrgDraftsPage() {
  return <OrgPostList mode="drafts" />;
}
