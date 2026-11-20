/**
 * Window events that let any signed-in screen talk to the shell without
 * importing it: open the profile side panel, open the profile editor on one
 * of its sections, and tell everything that shows the profile that it changed.
 */

export const OPEN_PROFILE_EVENT = 'iihub:open-profile';
export const EDIT_PROFILE_EVENT = 'iihub:edit-profile';
export const PROFILE_UPDATED_EVENT = 'iihub:profile-updated';
export const ACCOUNT_UPDATED_EVENT = 'iihub:account-updated';

/** The parts of the profile that can be edited after setup. */
export type ProfileSection = 'about' | 'education' | 'experience' | 'certifications' | 'skills' | 'all';

export const openProfilePanel = () => window.dispatchEvent(new Event(OPEN_PROFILE_EVENT));

/** Ask for the profile editor; the (optional) section hint picks the section it opens on, and "all" (or nothing) starts at About you. */
export const editProfileSection = (section?: ProfileSection) =>
  window.dispatchEvent(new CustomEvent<ProfileSection | undefined>(EDIT_PROFILE_EVENT, { detail: section }));

export const announceProfileUpdated = () => window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));

/** The name, email or mobile changed or was verified: reload the account details. */
export const announceAccountUpdated = () => window.dispatchEvent(new Event(ACCOUNT_UPDATED_EVENT));
