'use client';

import { useEffect, useRef } from 'react';
import lottie from 'lottie-web';

type Props = {
  animationData: object;
};

export default function LottiePlayer({ animationData }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;

    // Respect "reduce motion" in the user's OS settings.
    const reduceMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)',
    ).matches;

    const instance = lottie.loadAnimation({
      container: containerRef.current,
      renderer: 'svg',
      loop: !reduceMotion,
      autoplay: !reduceMotion,
      animationData,
      rendererSettings: {
        // "meet" fits the whole animation inside the 250px box without
        // cropping, whatever size the artist exported it at.
        preserveAspectRatio: 'xMidYMid meet',
      },
    });

    return () => {
      instance.destroy();
    };
  }, [animationData]);

  return <div ref={containerRef} style={{ width: '100%', height: '250px' }} />;
}