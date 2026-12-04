'use client';

import { useEffect, useRef } from 'react';
import type { AnimationItem } from 'lottie-web';

type AudienceLottieProps = {
  id: string;
  path: string;
  label: string;
  active: boolean;
  onReady: (id: string) => void;
};

export default function AudienceLottie({ id, path, label, active, onReady }: AudienceLottieProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<AnimationItem | null>(null);
  const activeRef = useRef(active);

  useEffect(() => {
    activeRef.current = active;
    const animation = animationRef.current;
    if (!animation) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      animation.goToAndStop(0, true);
    } else if (active) {
      animation.play();
    } else {
      animation.pause();
    }
  }, [active]);

  useEffect(() => {
    let cancelled = false;
    let animation: AnimationItem | undefined;
    const container = containerRef.current;

    if (!container) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPlayback = () => {
      if (!animation) return;
      if (motion.matches) animation.goToAndStop(0, true);
      else if (activeRef.current) animation.play();
      else animation.pause();
    };
    const onLoaded = () => {
      syncPlayback();
      onReady(id);
    };
    const onDataFailed = () => console.error(`Failed to load audience animation: ${path}`);
    motion.addEventListener('change', syncPlayback);

    import('lottie-web')
      .then(({ default: lottie }) => {
        if (cancelled || !containerRef.current) return;

        animation = lottie.loadAnimation({
          container: containerRef.current,
          renderer: 'svg',
          loop: true,
          autoplay: false,
          path,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: true,
            hideOnTransparent: true,
          },
        });
        animationRef.current = animation;
        animation.addEventListener('DOMLoaded', onLoaded);
        animation.addEventListener('data_failed', onDataFailed);
      })
      .catch((error: unknown) => console.error('Failed to initialize audience animation.', error));

    return () => {
      cancelled = true;
      motion.removeEventListener('change', syncPlayback);
      if (animation) {
        animation.removeEventListener('DOMLoaded', onLoaded);
        animation.removeEventListener('data_failed', onDataFailed);
      }
      animation?.destroy();
      animationRef.current = null;
    };
  }, [id, onReady, path]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={label}
      className="flex h-full w-full items-center justify-center bg-transparent [&_svg]:h-full [&_svg]:w-full"
    />
  );
}
