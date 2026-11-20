/**
 * Wording shared by the organisation settings pages and their tests. Kept out
 * of the page files because a Next.js page may only export the page itself.
 */

/** Why an organisation admin cannot change their email on the settings page. */
export const EMAIL_LOCKED_REASON =
  "This email proves your organisation's work domain; it may only change to another address on that same verified domain.";

/** What the one admin of an organisation can do today. */
export const ADMIN_CAN = [
  'Edit the organisation profile',
  'See the verification status and its history',
  'See the organisation’s posts, drafts, engagement and credits',
  'Change your own name, mobile and password',
];
