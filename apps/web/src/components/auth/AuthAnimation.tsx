'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const PLACEHOLDER_CLASS = 'mx-auto h-[250px] w-full max-w-xs';

const LottiePlayer = dynamic(() => import('./LottiePlayer'), {
  ssr: false,
  loading: () => <div className={PLACEHOLDER_CLASS} />,
});

/**
 * One in-flight (or settled) fetch per animation file.
 *
 * The visual is mounted in TWO places on purpose — inside the card on
 * mobile, and in the side panel on tablet/desktop. Only one of the two is
 * ever visible, but both mount, so without this cache a 129KB `profile.json`
 * would be requested twice. The browser would serve the second from HTTP
 * cache anyway; this simply skips the duplicate round trip and the duplicate
 * parse.
 */
const cache = new Map<string, Promise<object>>();

function loadAnimation(name: string): Promise<object> {
  const cached = cache.get(name);
  if (cached) return cached;

  const request = fetch(`/${name}.json`).then((response) => {
    if (!response.ok) throw new Error('Animation failed to load');
    return response.json();
  });

  // Drop a failure so a later mount can retry instead of being poisoned
  // by one offline moment.
  request.catch(() => cache.delete(name));

  cache.set(name, request);
  return request;
}

type Props = {
  animation: 'profile' | 'email' | 'security' | 'organization' | 'login';
};

export default function AuthAnimation({ animation }: Props) {
  const [animationData, setAnimationData] = useState<object | null>(null);

  useEffect(() => {
    let active = true;
    setAnimationData(null);

    loadAnimation(animation)
      .then((data) => {
        if (active) setAnimationData(data);
      })
      .catch((error) => console.error(error));

    return () => {
      active = false;
    };
  }, [animation]);

  if (!animationData) {
    return <div className={PLACEHOLDER_CLASS} />;
  }

  return (
    <div className="mx-auto w-full max-w-xs">
      <LottiePlayer animationData={animationData} />
    </div>
  );
}