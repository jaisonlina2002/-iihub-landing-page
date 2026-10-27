import type { OrgProfileView } from '@/lib/api/orgProfile';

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
    profile,
    completeness: filled
      ? { percent: 100, missing: [] }
      : { percent: 0, missing },
  };
}
