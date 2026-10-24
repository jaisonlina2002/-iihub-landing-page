'use client';

import { useEffect, useState } from 'react';

import { getProfileSetup, type ProfileSetupData } from '@/lib/api/profileSetup';

/** The signed-in person's profile, loaded once per screen. */
export function useMe() {
  const [me, setMe] = useState<ProfileSetupData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getProfileSetup()
      .then((d) => !cancelled && setMe(d))
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Something went wrong.');
      });
    return () => {
      cancelled = true;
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
