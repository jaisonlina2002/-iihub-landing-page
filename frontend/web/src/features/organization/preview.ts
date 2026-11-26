import type { OrgDashboard, OrgProfileView, OrgVerification } from '@/features/organization/api/orgProfile';

/**
 * Development-only design preview for the organisation screens.
 *
 *   /org/profile-setup?preview=1
 *   /org/dashboard?preview=1&status=rejected&kind=institution&filled=1
 *
 * It never calls the API, so the screens can be reviewed without a signed-in
 * session. Sample content is marked as sample. Returns null in production or
 * when `preview=1` is absent.
 */
export function orgPreview(search: string): OrgProfileView | null {
  if (process.env.NODE_ENV === 'production') return null;
  const params = new URLSearchParams(search);
  if (params.get('preview') !== '1') return null;

  const institution = params.get('kind') === 'institution';
  const filled = params.get('filled') === '1';
  const status = params.get('status') ?? 'pending_approval';

  const profile = {
    about: filled ? 'Sample text: what the organisation does and who it works with.' : null,
    city: filled ? 'Chennai' : null,
    website: filled ? 'https://sample.example' : null,
    linkedinUrl: null,
    contactEmail: null,
    tagline: filled && !institution ? 'Sample tagline' : null,
    industry: filled && !institution ? 'Robotics' : null,
    sizeBand: filled && !institution ? '11-50' : null,
    foundedYear: null,
    address: null,
    state: filled && institution ? 'Tamil Nadu' : null,
    establishedYear: null,
    accreditation: null,
  };

  const missing = institution
    ? ['about', 'city', 'website', 'state']
    : ['about', 'city', 'website', 'industry', 'sizeBand'];

  return {
    kind: institution ? 'institution' : 'organization',
    id: 'preview',
    slug: 'sample-organisation',
    name: institution ? 'Sample Institute of Technology' : 'Sample Organisation',
    type: institution ? 'university' : 'startup',
    domain: 'sample.example',
    status,
    verified: true,
    statusReason: status === 'rejected' || status === 'suspended' ? 'Sample reason shown in preview.' : null,
    logoUrl: null,
    coverUrl: null,
    profile,
    completeness: filled
      ? { percent: 100, missing: [] }
      : { percent: 0, missing },
  };
}

/**
 * The dashboard figures for the same preview. Zeros by default (what a new
 * organisation really sees); `filled=1` adds sample posts and credits so the
 * lists can be reviewed. Titles say they are samples.
 */
export function orgDashboardPreview(search: string): OrgDashboard | null {
  const view = orgPreview(search);
  if (!view) return null;
  const filled = new URLSearchParams(search).get('filled') === '1';
  if (!filled) {
    return {
      kind: view.kind,
      accountId: 'preview',
      viewer: { name: 'Sample Admin', designation: 'Sample designation', role: 'admin' },
      members: { active: 1 },
      activity: [],
      posts: { published: 0, drafts: 0 },
      engagement: { likes: 0, comments: 0, reshares: 0 },
      followers: view.kind === 'institution' ? null : 0,
      applications: { total: 0, pending: 0 },
      people: { current: 0, past: 0 },
      associations: view.kind === 'institution' ? { active: 0, pending: 0 } : null,
      trend: previewTrend(false),
      week: { current: emptyWeek(), previous: emptyWeek() },
      topPosts: [],
      credits: { balance: 0, recent: [] },
      recentPosts: [],
    };
  }
  const now = new Date().toISOString();
  return {
    kind: view.kind,
    accountId: 'preview',
    viewer: { name: 'Sample Admin', designation: 'Sample designation', role: 'admin' },
    members: { active: 1 },
    activity: [
      { kind: 'post_published', at: now, postId: 'preview-1', title: 'Sample: Embedded systems internship' },
      { kind: 'domain_verified', at: now },
      { kind: 'registered', at: now },
    ],
    posts: { published: 2, drafts: 1 },
    engagement: { likes: 12, comments: 4, reshares: 2 },
    followers: view.kind === 'institution' ? null : 37,
    applications: { total: 14, pending: 5 },
    people: { current: 42, past: 118 },
    associations: view.kind === 'institution' ? { active: 36, pending: 4 } : null,
    trend: previewTrend(true),
    week: {
      current: { likes: 9, comments: 3, reshares: 2, follows: 6, posts: 1, applications: 6 },
      previous: { likes: 3, comments: 1, reshares: 0, follows: 2, posts: 1, applications: 2 },
    },
    topPosts: [
      { id: 'preview-1', title: 'Sample: Embedded systems internship', postType: 'internship_opening', publishedAt: now, likes: 9, comments: 3, reshares: 2, score: 21 },
      { id: 'preview-2', title: 'Sample: Campus hackathon', postType: 'hackathon', publishedAt: now, likes: 3, comments: 1, reshares: 0, score: 5 },
    ],
    credits: {
      balance: 8,
      recent: [
        { amount: -1, reason: 'publish', postId: 'preview-1', createdAt: now },
        { amount: 10, reason: 'top_up', postId: null, createdAt: now },
      ],
    },
    recentPosts: [
      { id: 'preview-1', title: 'Sample: Embedded systems internship', postType: 'internship_opening', status: 'published', updatedAt: now, publishedAt: now, likes: 9, comments: 3, reshares: 2 },
      { id: 'preview-2', title: 'Sample: Campus hackathon', postType: 'hackathon', status: 'published', updatedAt: now, publishedAt: now, likes: 3, comments: 1, reshares: 0 },
      { id: 'preview-3', title: null, postType: 'job_opening', status: 'draft', updatedAt: now, publishedAt: null, likes: 0, comments: 0, reshares: 0 },
    ],
  };
}

function emptyWeek() {
  return { likes: 0, comments: 0, reshares: 0, follows: 0, posts: 0, applications: 0 };
}

/** 30 sample days, oldest first. Deterministic, so screenshots do not change between loads. */
function previewTrend(filled: boolean) {
  const today = new Date();
  return Array.from({ length: 30 }, (_, i) => {
    const day = new Date(today.getTime() - (29 - i) * 86_400_000).toISOString().slice(0, 10);
    const wave = filled ? Math.max(0, Math.round(3 + 3 * Math.sin(i / 3) + (i > 22 ? 3 : 0))) : 0;
    return { day, likes: wave, comments: filled ? Math.floor(wave / 3) : 0, reshares: filled && i % 6 === 0 ? 1 : 0, follows: filled ? i % 4 === 0 ? 1 : 0 : 0, posts: 0, applications: filled && i % 5 === 0 ? 1 : 0 };
  });
}

/** The verification page for the same preview: status from `status=`, a short sample history. */
export function orgVerificationPreview(search: string): OrgVerification | null {
  const view = orgPreview(search);
  if (!view) return null;
  const now = new Date().toISOString();
  return {
    kind: view.kind,
    status: view.status,
    verified: view.verified,
    domain: view.domain,
    statusReason: view.statusReason,
    method: 'work_email_domain',
    registeredAt: now,
    domainVerifiedAt: now,
    history: [
      { kind: 'domain_verified', at: now },
      { kind: 'registered', at: now },
    ],
  };
}
