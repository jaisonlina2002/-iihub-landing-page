/**
 * Privacy settings of a profile: who can see it, and whether the email address
 * and mobile number stay hidden. Set on the account page.
 *
 * The screen uses readable labels ("Custom", "Workplace"); the API uses
 * lower-case names ("custom", "work"). The two mappings live here.
 */

export interface PrivacyValues {
  /** "Public", "Private" or "Custom". */
  visibility: string;
  /** With Custom: "College", "Workplace" and "School". */
  visibilityAudience: string[];
  /** With Custom: usernames of the people it is shared with. */
  visibilityPeople: string[];
  /** Keep the email address and mobile number off the profile. */
  hideContactInfo: boolean;
  /** Let custom alerts built by others use your public profile (school, organisation, city, skills). */
  allowAlertMatching: boolean;
}

export const DEFAULT_PRIVACY: PrivacyValues = {
  visibility: 'Public',
  visibilityAudience: [],
  visibilityPeople: [],
  hideContactInfo: true,
  allowAlertMatching: true,
};

export const VISIBILITY_OPTIONS = [
  { value: 'Public', hint: 'Anyone on the platform can see your profile.' },
  { value: 'Private', hint: 'Only you can see your profile.' },
  { value: 'Custom', hint: 'Share it only with the groups and people you choose.' },
];

/** With Custom: the groups a profile can be shared with. */
export const AUDIENCE_OPTIONS = [
  { value: 'College', hint: 'People from your college' },
  { value: 'Workplace', hint: 'People from where you work' },
  { value: 'School', hint: 'People from your school' },
];

/** The most people a Custom profile can be shared with by name. */
export const MAX_VISIBILITY_PEOPLE = 25;

export const USERNAME_PATTERN = /^[a-z][a-z0-9._]{2,29}$/;

export const CUSTOM_AUDIENCE_REQUIRED =
  'Choose at least one group or person who can see your profile.';

const AUDIENCE_TO_API: Record<string, string> = {
  College: 'college',
  Workplace: 'work',
  School: 'school',
};
const AUDIENCE_FROM_API: Record<string, string> = {
  college: 'College',
  work: 'Workplace',
  school: 'School',
};
const VISIBILITY_FROM_API: Record<string, string> = {
  public: 'Public',
  private: 'Private',
  custom: 'Custom',
};

/** An error message, or null when the settings can be saved. */
export function validatePrivacy(values: PrivacyValues): string | null {
  if (
    values.visibility === 'Custom' &&
    values.visibilityAudience.length === 0 &&
    values.visibilityPeople.length === 0
  ) {
    return CUSTOM_AUDIENCE_REQUIRED;
  }
  return null;
}

/** What the screen holds -> what the API takes. */
export function privacyToApi(values: PrivacyValues) {
  return {
    visibility: values.visibility.trim().toLowerCase(),
    visibilityAudience: values.visibilityAudience
      .map((label) => AUDIENCE_TO_API[label])
      .filter(Boolean),
    visibilityPeople: values.visibilityPeople,
    hideContactInfo: values.hideContactInfo,
    allowAlertMatching: values.allowAlertMatching,
  };
}

/** What the API returns -> what the screen holds. */
export function privacyFromApi(raw: unknown): PrivacyValues {
  const data = (raw ?? {}) as Record<string, unknown>;
  const audience = Array.isArray(data.visibilityAudience) ? data.visibilityAudience : [];
  const people = Array.isArray(data.visibilityPeople) ? data.visibilityPeople : [];
  return {
    visibility: VISIBILITY_FROM_API[String(data.visibility ?? '').toLowerCase()] ?? 'Public',
    visibilityAudience: audience
      .map((name) => AUDIENCE_FROM_API[String(name)])
      .filter((label): label is string => Boolean(label)),
    visibilityPeople: people.map(String),
    // Hidden unless the server says otherwise.
    hideContactInfo: data.hideContactInfo !== false,
    // On unless the server says the person turned it off.
    allowAlertMatching: data.allowAlertMatching !== false,
  };
}
