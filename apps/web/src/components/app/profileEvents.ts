/**
 * Window events that let any signed-in screen talk to the shell without
 * importing it: open the profile side panel, open one section of the profile
 * editor, and tell everything that shows the profile that it changed.
 */

export const OPEN_PROFILE_EVENT = 'iihub:open-profile';
export const EDIT_PROFILE_EVENT = 'iihub:edit-profile';
export const PROFILE_UPDATED_EVENT = 'iihub:profile-updated';
export const ACCOUNT_UPDATED_EVENT = 'iihub:account-updated';

/** The parts of the profile that can be edited after setup. */
export type ProfileSection = 'about' | 'education' | 'experience' | 'certifications' | 'skills' | 'all';

export const openProfilePanel = () => window.dispatchEvent(new Event(OPEN_PROFILE_EVENT));

export const editProfileSection = (section: ProfileSection) =>
  window.dispatchEvent(new CustomEvent<ProfileSection>(EDIT_PROFILE_EVENT, { detail: section }));

export const announceProfileUpdated = () => window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));

/** The name, email or mobile changed or was verified: reload the account details. */
export const announceAccountUpdated = () => window.dispatchEvent(new Event(ACCOUNT_UPDATED_EVENT));
