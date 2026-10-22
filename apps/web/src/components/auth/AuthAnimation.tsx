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
 * ever visible, but both mount, so without this cache the same JSON would
 * be requested twice. This skips the duplicate round trip and the
 * duplicate parse.
 */
const cache = new Map<string, Promise<object>>();

function loadAnimation(name: string): Promise<object> {
  const cached = cache.get(name);
  if (cached) return cached;

  const request = fetch(`/${name}.json`).then((response) => {
    if (!response.ok) throw new Error(`Animation "${name}" failed to load`);
    return response.json();
  });

  // Drop a failure so a later mount can retry instead of being poisoned
  // by one offline moment.
  request.catch(() => cache.delete(name));

  cache.set(name, request);
  return request;
}

type Props = {
  /**
   * File name in /public, without `.json`. Keep file names lowercase:
   * Linux servers are case-sensitive, so `Login.json` would work on
   * Windows but fail after deploy.
   */
  animation: 'login' | 'profile' | 'email' | 'security' | 'organization' | 'business-team' | 'otp' | 'reset' | 'welcome';
  /** Fill the parent's box instead of the small 250px card visual. */
  fill?: boolean;
};

export default function AuthAnimation({ animation, fill = false }: Props) {
  const [animationData, setAnimationData] = useState<object | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setAnimationData(null);
    setFailed(false);

    loadAnimation(animation)
      .then((data) => {
        if (active) setAnimationData(data);
      })
      .catch((error) => {
        console.error(error);
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [animation]);

  // Failed to load: keep the same 250px box so the layout never jumps.
  if (failed) {
    return <div className={PLACEHOLDER_CLASS} aria-hidden="true" />;
  }

  if (!animationData) {
    return <div className={PLACEHOLDER_CLASS} />;
  }

  if (fill) {
    return (
      <div className="h-full w-full">
        <LottiePlayer animationData={animationData} height="100%" />
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-xs">
      <LottiePlayer animationData={animationData} />
    </div>
  );
}