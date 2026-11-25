'use client';

import { useEffect, useState } from 'react';

import { getProfileSetup, type ProfileSetupData } from '@/features/profile/api/profileSetup';

import { PROFILE_UPDATED_EVENT } from '../../features/profile/components/profileEvents';
import { displayMessage } from '@shared/api/user-message';

import { setSignedInHint } from './signedInHint';

/** The signed-in person's profile, loaded once per screen. */
export function useMe() {
  const [me, setMe] = useState<ProfileSetupData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      getProfileSetup()
        .then((d) => {
          // Signed in: lets the guest pages send this browser to the feed later.
          setSignedInHint(true);
          if (!cancelled) {
            setMe(d);
            setError(null);
          }
        })
        .catch((e: unknown) => {
          if (!cancelled) setError(displayMessage(e, 'Something went wrong.'));
        });
    load();
    // Reload whenever the profile editor saves, so every screen shows the change.
    window.addEventListener(PROFILE_UPDATED_EVENT, load);
    return () => {
      cancelled = true;
      window.removeEventListener(PROFILE_UPDATED_EVENT, load);
    };
  }, []);

  return { me, error };
}

/** The nine parts of a profile, the same ones the profile-setup preview counts. */
export function profileSteps(data: ProfileSetupData) {
  return [
    { label: 'Username', done: data.username.trim() !== '' },
    { label: 'Photo', done: data.avatarUrl !== '' },
    { label: 'Location', done: data.location.trim() !== '' },
    { label: 'About you', done: data.about.trim() !== '' },
    { label: 'Personas', done: data.personas.length > 0 },
    { label: 'Education', done: data.education.length > 0 },
    { label: 'Work', done: data.experience.length > 0 },
    { label: 'Skills', done: data.skills.length > 0 },
    { label: 'Languages', done: data.languages.some((l) => l.name.trim() !== '') },
  ];
}
