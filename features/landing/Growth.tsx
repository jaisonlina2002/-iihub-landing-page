'use client';

import { useEffect, useId, useRef, useState } from 'react';

const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const SEGMENT_DURATION = 900;

const GROWTH_3E = [
  {
    name: 'Education',
    share: 10,
    offset: 0,
    title: 'Learning through Training',
    description:
      'Courses, certifications and structured programmes. Useful, and most effective when paired with practice and people.',
    tone: 'education',
  },
  {
    name: 'Exposure',
    share: 20,
    offset: 10,
    title: 'Learning from Others',
    description:
      'Mentorship, feedback, coaching and peer learning. Learning sharpens when someone you trust is watching your work.',
    tone: 'exposure',
  },
  {
    name: 'Experience',
    share: 70,
    offset: 30,
    title: 'Learning by Doing',
    description:
      'Real projects, real challenges, real mistakes. This is where most growth happens, and where the hub points you first.',
    tone: 'experience',
  },
] as const;

export default function Growth() {
  const sectionRef = useRef<HTMLElement>(null);
  const maskId = useId();
  const [progress, setProgress] = useState<number | null>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (motion?.matches || !('IntersectionObserver' in window)) return;

    let frame = 0;
    let start: number | undefined;
    setProgress(0);
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        const animate = (time: number) => {
          start ??= time;
          const next = Math.min((time - start) / SEGMENT_DURATION, GROWTH_3E.length);
          setProgress(next);
          if (next < GROWTH_3E.length) frame = requestAnimationFrame(animate);
        };
        frame = requestAnimationFrame(animate);
      },
      { threshold: 0 },
    );
    observer.observe(section);

    const onMotionChange = () => {
      if (!motion?.matches) return;
      observer.disconnect();
      cancelAnimationFrame(frame);
      setProgress(null);
    };
    motion?.addEventListener?.('change', onMotionChange);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion?.removeEventListener?.('change', onMotionChange);
    };
  }, []);

  const segmentProgress = (index: number) => {
    if (progress === null) return 1;
    const value = Math.max(0, Math.min(1, progress - index));
    return value * value * (3 - 2 * value);
  };

  return (
    <section
      ref={sectionRef}
      id="growth"
      className="relative scroll-mt-24 overflow-hidden border-b border-slate-200 bg-white py-20 sm:py-28"
    >
      <div className={`${CONTAINER} relative z-10`}>
        <div className="mb-12 grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lp-reveal lg:col-span-6">
            <h2 className="font-heading text-3xl font-extrabold leading-[1.12] tracking-tight text-slate-900 text-balance sm:text-4xl lg:text-5xl">
              Competencies are built by doing,{' '}
              <br className="hidden sm:inline" />
              not just by learning
            </h2>
          </div>
          <p className="lp-reveal text-base leading-relaxed text-slate-600 sm:text-lg lg:col-span-6">
            Growth follows the 3Es: Experience, Exposure and Education. Here is
            how I2HUB thinks about building real capability for students,
            researchers, mentors and builders across India.
          </p>
        </div>

        <div className="lp-reveal text-center">
          <h3 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 text-balance sm:text-2xl">
            The 70-20-10 Rule: The 3Es of Competency Growth
          </h3>
          <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 text-balance sm:text-base">
            Courses alone do not build competence. Most of what makes someone capable comes from real work, from learning through people, and only a smaller share from structured training.
          </p>
        </div>

        <div className="mt-12 grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
          <div
            className="ihub-growth-donut mx-auto"
            role="img"
            aria-label="The 70-20-10 rule: 70 percent experience, 20 percent exposure, 10 percent education"
          >
            <svg viewBox="0 0 240 240" aria-hidden="true">
              <defs>
                <mask id={maskId}>
                  <rect width="240" height="240" fill="white" />
                  <path
                    d="M120 120V0 M120 120L190.53 22.92 M120 120L234.13 157.08"
                    stroke="black"
                    strokeWidth="2.5"
                  />
                </mask>
              </defs>
              <circle className="ihub-growth-donut-center" cx="120" cy="120" r="63" />
              <circle className="ihub-growth-donut-track" cx="120" cy="120" r="82" fill="none" strokeWidth="30" />
              <g mask={`url(#${maskId})`}>
                <g transform="rotate(-90 120 120)">
                  {GROWTH_3E.map((item, index) => (
                    <circle
                      key={item.name}
                      className={`ihub-growth-segment ihub-growth-${item.tone}`}
                      cx="120"
                      cy="120"
                      r="82"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="30"
                      pathLength="100"
                      strokeDasharray={`${item.share * segmentProgress(index)} ${100 - item.share * segmentProgress(index)}`}
                      strokeDashoffset={-item.offset}
                    />
                  ))}
                </g>
              </g>
            </svg>
            <span className="ihub-growth-donut-label font-heading" aria-hidden="true">3Es of Growth</span>
          </div>

          <div className="divide-y divide-slate-200">
            {GROWTH_3E.map((item, index) => (
              <article
                key={item.name}
                className="flex flex-col gap-3 py-7 first:pt-0 last:pb-0 sm:flex-row sm:gap-6"
              >
                <p
                  className={`ihub-growth-${item.tone} shrink-0 font-mono text-5xl font-black tracking-tight sm:w-28 sm:text-6xl`}
                  aria-label={`${item.share}%`}
                >
                  <span aria-hidden="true">{Math.floor(item.share * segmentProgress(index))}%</span>
                </p>
                <div className="min-w-0">
                  <h3 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
                    <span className={`ihub-growth-${item.tone} block font-mono text-xs font-bold uppercase tracking-widest`}>
                      {item.name}
                    </span>
                    <span className="mt-2 block">{item.title}</span>
                  </h3>
                  <p className="mt-4 text-sm leading-relaxed text-slate-600 sm:text-base">
                    {item.description}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
