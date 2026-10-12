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

    const instance = lottie.loadAnimation({
      container: containerRef.current,
      renderer: 'svg',
      loop: true,
      autoplay: true,
      animationData,
    });

    return () => {
      instance.destroy();
    };
  }, [animationData]);

  return <div ref={containerRef} style={{ width: '100%', height: '250px' }} />;
}