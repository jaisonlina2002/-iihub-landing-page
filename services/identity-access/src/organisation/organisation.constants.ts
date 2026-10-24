/** Company size bands the profile form offers (organizations.size_band). */
export const SIZE_BANDS = [
  '1-10',
  '11-50',
  '51-200',
  '201-500',
  '501-1000',
  '1000+',
] as const;

/** The earliest year a company or institute can have been founded. */
export const FOUNDED_YEAR_MIN = 1800;

/** Fields only a company has, and fields only an institute has. */
export const ORG_ONLY_FIELDS = [
  'tagline',
  'industry',
  'sizeBand',
  'foundedYear',
  'address',
] as const;

export const INSTITUTION_ONLY_FIELDS = [
  'state',
  'establishedYear',
  'accreditation',
] as const;

export const ORG_PROFILE_MESSAGES = {
  NOT_FOUND: 'No organisation or institution found for this account.',
  PAGE_NOT_FOUND: 'Page not found.',
  WRONG_KIND: (field: string, kind: string) =>
    `"${field}" does not apply to a ${kind}.`,
} as const;

/** What counts toward "profile complete", per kind. */
export const REQUIRED_FOR_COMPLETE = {
  organization: ['about', 'city', 'website', 'industry', 'sizeBand'],
  institution: ['about', 'city', 'state', 'website'],
} as const;
