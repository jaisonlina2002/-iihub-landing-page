'use client';

import { useEffect, useRef } from 'react';
import lottie from 'lottie-web';

type Props = {
  animationData: object;
  /** CSS height of the box; the 250px default suits the small card visuals. */
  height?: string;
};

export default function LottiePlayer({ animationData, height = '250px' }: Props) {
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

  return <div ref={containerRef} style={{ width: '100%', height }} />;
}