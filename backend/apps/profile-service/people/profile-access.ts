/**
 * Who may see a person's whole profile. One function, so a change to the rule
 * is made here and nowhere else (like canViewPublished for posts).
 *
 * - A person always sees their own.
 * - Public: everyone signed in.
 * - Private: the card (name, photo, username, headline) and a Connect button;
 *   the whole profile once connected (request accepted).
 * - Custom: the people and groups the owner named (the same college, school
 *   or workplace), and connections.
 */
export type ProfileView = 'full' | 'card';

export interface ProfileOwner {
  visibility: string;
  visibilityAudience: string[];
  visibilityPeople: string[];
}

export interface ProfileViewer {
  username: string;
  sharesCollege: boolean;
  sharesSchool: boolean;
  sharesWork: boolean;
  /** An accepted connection between viewer and owner. */
  connected: boolean;
}

export function profileView(owner: ProfileOwner, viewer: ProfileViewer): ProfileView {
  if (owner.visibility === 'public') return 'full';
  if (viewer.connected) return 'full';
  if (owner.visibility === 'custom') {
    if (owner.visibilityPeople.includes(viewer.username)) return 'full';
    const groups = owner.visibilityAudience;
    if (
      (groups.includes('college') && viewer.sharesCollege) ||
      (groups.includes('school') && viewer.sharesSchool) ||
      (groups.includes('work') && viewer.sharesWork)
    ) {
      return 'full';
    }
  }
  return 'card';
}
