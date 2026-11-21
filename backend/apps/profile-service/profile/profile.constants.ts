/**
 * M2-4-05 profile-setup constraints. The limits mirror the sprint plan and
 * frontend/src/shared/validation/profileSetup.ts so both sides refuse the same
 * values.
 */

export const PROFILE_LIMITS = {
  USERNAME_MIN: 3,
  USERNAME_MAX: 30,
  LOCATION_MAX: 150,
  ABOUT_MAX: 3000,
  PERSONAS_MAX: 5,
  EDUCATION_ENTRIES_MAX: 10,
  EXPERIENCE_ENTRIES_MAX: 10,
  SKILLS_MAX: 30,
  SKILL_LENGTH_MAX: 50,
  LANGUAGES_MAX: 15,
  CERTIFICATIONS_MAX: 20,
  CERTIFICATION_NAME_MAX: 150,
  CERTIFICATION_ISSUER_MAX: 150,
  CERTIFICATION_URL_MAX: 500,
  CERTIFICATION_YEAR_MIN: 1950,
  CERTIFICATION_YEAR_MAX: 2100,
  USERNAME_CHANGE_COOLDOWN_DAYS: 30,
  // A 256px JPEG data URL is ~20-40 KB. The cap keeps every request well under
  // the 100 KB default body limit and keeps users.avatar_url small.
  AVATAR_MAX_CHARS: 60_000,
  COVER_MAX_CHARS: 250_000,
} as const;

/**
 * What users.avatar_url may hold: a small image the browser resized and
 * encoded itself (png / jpeg / webp data URL), or an https link such as the
 * Google profile photo stored at Google sign-in.
 */
/**
 * The cover across the profile card: one of the built-in presets ("preset:" and
 * a short id) or an uploaded image on our media host. The shape check is here;
 * ProfileService (MediaAssetsService.acceptImageField) accepts a link only when
 * it is one of the person's own uploaded covers, and a data URL only when it is
 * the value already stored (no new base64 images).
 */
export const COVER_PATTERN =
  /^(preset:[a-z0-9-]{1,30}|data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}|https:\/\/[^\s]+)$/;

export const AVATAR_PATTERN =
  /^(data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}|https:\/\/[^\s]+)$/;

/** The DB CHECK on user_education.qualification_level. */
export const EDUCATION_LEVELS = [
  'school',
  'higher_secondary',
  'diploma',
  'bachelor',
  'master',
  'phd',
] as const;

/** The DB CHECK on users.visibility. */
export const PROFILE_VISIBILITIES = ['public', 'private', 'custom'] as const;

/** With `custom`: which of the person's own groups can see the profile. */
export const VISIBILITY_AUDIENCES = ['college', 'work', 'school'] as const;

/** With `custom`: the most named people a profile can be shared with. */
export const VISIBILITY_PEOPLE_MAX = 25;

/**
 * Language level is a free label ("Conversational", "Native", ...) - the plan
 * asks for "languages with level" but names no closed list, so only the
 * length is capped.
 */
export const LANGUAGE_LEVEL_MAX = 30;

export const PROFILE_MESSAGES = {
  USERNAME_FORMAT:
    'Use 3-30 characters, start with a letter, and use only a-z, 0-9, dot or underscore.',
  USERNAME_TAKEN: 'This username is taken',
  USERNAME_COOLDOWN:
    'You can change your username once every 30 days',
  CUSTOM_AUDIENCE_REQUIRED:
    'Choose at least one group or person who can see your profile.',
  ABOUT_MAX: `About me must be at most ${PROFILE_LIMITS.ABOUT_MAX} characters`,
  AVATAR_FORMAT:
    'Profile picture must be a small PNG, JPEG or WebP image, or an https link',
  COVER_FORMAT: 'The cover must be one of the built-in covers or a small PNG, JPEG or WebP image',
} as const;
