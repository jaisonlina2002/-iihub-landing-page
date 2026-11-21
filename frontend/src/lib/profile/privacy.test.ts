import {
  CUSTOM_AUDIENCE_REQUIRED,
  DEFAULT_PRIVACY,
  privacyFromApi,
  privacyToApi,
  validatePrivacy,
} from './privacy';

describe('privacy settings', () => {
  it('turns what the screen holds into API names', () => {
    expect(
      privacyToApi({
        visibility: 'Custom',
        visibilityAudience: ['College', 'Workplace', 'School'],
        visibilityPeople: ['ravi.s'],
        hideContactInfo: false,
        allowAlertMatching: true,
      }),
    ).toEqual({
      visibility: 'custom',
      visibilityAudience: ['college', 'work', 'school'],
      visibilityPeople: ['ravi.s'],
      hideContactInfo: false,
      allowAlertMatching: true,
    });
  });

  it('turns an API answer back into screen labels', () => {
    expect(
      privacyFromApi({
        visibility: 'custom',
        visibilityAudience: ['work', 'college', 'nonsense'],
        visibilityPeople: ['ravi.s'],
        hideContactInfo: false,
      }),
    ).toEqual({
      visibility: 'Custom',
      visibilityAudience: ['Workplace', 'College'],
      visibilityPeople: ['ravi.s'],
      hideContactInfo: false,
      allowAlertMatching: true, // on unless the server says it was turned off
    });
  });

  it('falls back to public with hidden contact details when the answer is empty or odd', () => {
    expect(privacyFromApi(null)).toEqual(DEFAULT_PRIVACY);
    expect(privacyFromApi({ visibility: 'friends' }).visibility).toBe('Public');
  });

  it('a custom profile must name a group or a person', () => {
    expect(validatePrivacy({ ...DEFAULT_PRIVACY, visibility: 'Custom' })).toBe(CUSTOM_AUDIENCE_REQUIRED);
    expect(validatePrivacy({ ...DEFAULT_PRIVACY, visibility: 'Custom', visibilityPeople: ['ravi.s'] })).toBeNull();
    expect(validatePrivacy({ ...DEFAULT_PRIVACY, visibility: 'Custom', visibilityAudience: ['School'] })).toBeNull();
    expect(validatePrivacy({ ...DEFAULT_PRIVACY, visibility: 'Private' })).toBeNull();
  });
});
