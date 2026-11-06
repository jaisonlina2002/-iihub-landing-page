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
  'fundingStage',
  'businessModel',
] as const;

export const INSTITUTION_ONLY_FIELDS = [
  'state',
  'establishedYear',
  'accreditation',
  'affiliation',
] as const;

export const ORG_PROFILE_MESSAGES = {
  NOT_FOUND: 'No organisation or institution found for this account.',
  PAGE_NOT_FOUND: 'Page not found.',
  IMAGE_FORMAT: 'The image must be a small PNG, JPEG or WebP picture',
  WRONG_KIND: (field: string, kind: string) =>
    `"${field}" does not apply to a ${kind}.`,
} as const;

/** What counts toward "profile complete", per kind. */
export const REQUIRED_FOR_COMPLETE = {
  organization: ['about', 'city', 'website', 'industry', 'sizeBand'],
  institution: ['about', 'city', 'state', 'website'],
} as const;

/**
 * The logo and cover of a page: a small image the browser has already resized
 * and encoded (PNG, JPEG or WebP data URL). Never a link, so nothing is fetched
 * from another site. A 256px logo is ~20-40 KB; a 1200x300 cover is ~60-150 KB.
 */
export const ORG_IMAGE_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

export const ORG_IMAGE_LIMITS = {
  LOGO_MAX_CHARS: 60_000,
  COVER_MAX_CHARS: 250_000,
} as const;

/** How a company is funded and how it earns: the two pick lists on the details step. */
export const FUNDING_STAGES = [
  'Bootstrapped',
  'Pre-seed',
  'Seed',
  'Series A',
  'Series B+',
  'Profitable',
  'Not applicable',
] as const;

export const BUSINESS_MODELS = [
  'B2B',
  'B2C',
  'B2B2C',
  'Marketplace',
  'Non-profit',
  'Government',
] as const;
