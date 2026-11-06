'use client';

import OrgPostList from '@/components/org/OrgPostList';

/** The organisation's published posts (GET /api/posts/published). */
export default function OrgPostsPage() {
  return <OrgPostList mode="published" />;
}
