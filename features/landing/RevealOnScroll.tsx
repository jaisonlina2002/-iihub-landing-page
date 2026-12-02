'use client';

import { useEffect } from 'react';

const SELECTOR = '.lp-reveal, .lp-bar';

export default function RevealOnScroll() {
  useEffect(() => {
    const root = document.documentElement;
    const elements = Array.from(document.querySelectorAll<HTMLElement>(SELECTOR));
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motion?.matches) {
      elements.forEach((el) => el.classList.add('is-revealed'));
      return;
    }
    if (typeof window.IntersectionObserver !== 'function') return;

    const pending = new Set<Element>(elements.filter((el) => !el.classList.contains('is-revealed')));
    if (pending.size === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('is-revealed');
          pending.delete(entry.target);
          observer.unobserve(entry.target);
        }
        if (pending.size === 0) observer.disconnect();
      },
      { threshold: 0 },
    );

    pending.forEach((el) => observer.observe(el));
    root.classList.add('js-reveal');

    const onMotionChange = () => {
      if (!motion?.matches) return;
      pending.forEach((el) => el.classList.add('is-revealed'));
      pending.clear();
      observer.disconnect();
    };
    motion?.addEventListener?.('change', onMotionChange);

    return () => {
      motion?.removeEventListener?.('change', onMotionChange);
      observer.disconnect();
      root.classList.remove('js-reveal');
    };
  }, []);

  return null;
}
