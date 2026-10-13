'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';

const PLACEHOLDER_CLASS = 'mx-auto h-[250px] w-full max-w-xs';

const LottiePlayer = dynamic(() => import('./LottiePlayer'), {
  ssr: false,
  loading: () => <div className={PLACEHOLDER_CLASS} />,
});

type Props = {
  animation: 'profile' | 'email' | 'security' | 'organization';
};

export default function AuthAnimation({ animation }: Props) {
  const [animationData, setAnimationData] = useState<object | null>(null);

  useEffect(() => {
    let active = true;
    setAnimationData(null);

    fetch(`/${animation}.json`)
      .then((response) => {
        if (!response.ok) throw new Error('Animation failed to load');
        return response.json();
      })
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