'use client';

import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';

type AudienceLottieProps = {
  path: string;
  label: string;
};

export default function AudienceLottie({ path, label }: AudienceLottieProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let animation: AnimationItem | undefined;
    let onLoaded: (() => void) | undefined;
    const container = containerRef.current;

    if (!container) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    import('lottie-web')
      .then(({ default: lottie }) => {
        if (cancelled || !containerRef.current) return;

        animation = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: !prefersReducedMotion,
          autoplay: !prefersReducedMotion,
          path,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: true,
            hideOnTransparent: true,
          },
        });

        if (prefersReducedMotion) {
          onLoaded = () => animation?.goToAndStop(0, true);
          animation.addEventListener('DOMLoaded', onLoaded);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
      if (animation && onLoaded) {
        animation.removeEventListener('DOMLoaded', onLoaded);
      }
      animation?.destroy();
    };
  }, [path]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      className="flex h-full w-full items-center justify-center bg-transparent [&_svg]:h-full [&_svg]:w-full"
    />
  );
}
