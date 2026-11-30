'use client';

import { useEffect, useRef, useState } from 'react';

const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';

const GROWTH_3E = [
  {
    name: 'Experience',
    share: 70,
    title: 'Learning by Doing',
    description:
      'Real projects, real challenges, real mistakes. This is where most growth happens, and where the hub points you first.',
    tone: 'experience',
  },
  {
    name: 'Exposure',
    share: 20,
    title: 'Learning from Others',
    description:
      'Mentorship, feedback, coaching and peer learning. Learning sharpens when someone you trust is watching your work.',
    tone: 'exposure',
  },
  {
    name: 'Education',
    share: 10,
    title: 'Learning through Training',
    description:
      'Courses, certifications and structured programmes. Useful, and most effective when paired with practice and people.',
    tone: 'education',
  },
] as const;

type Tone = (typeof GROWTH_3E)[number]['tone'];
type Values = Record<Tone, number>;

const FINAL_VALUES: Values = { experience: 70, exposure: 20, education: 10 };
const EMPTY_VALUES: Values = { experience: 0, exposure: 0, education: 0 };
const STAGES = [
  { tone: 'experience', target: 70, duration: 1500 },
  { tone: 'exposure', target: 20, duration: 1500 },
  { tone: 'education', target: 10, duration: 1500 },
] as const;
const PAUSE_MS = 2000;

function easeOut(progress: number) {
  return 1 - Math.pow(1 - progress, 3);
}

export default function Growth() {
  const sectionRef = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [values, setValues] = useState<Values>(FINAL_VALUES);

  useEffect(() => {
    if (!window.matchMedia) return;

    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(query.matches);

    update();
    query.addEventListener?.('change', update);

    return () => query.removeEventListener?.('change', update);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || reducedMotion || !('IntersectionObserver' in window)) return;

    const observer = new IntersectionObserver(
      ([entry]) => setVisible(Boolean(entry?.isIntersecting)),
      { threshold: 0.2 }
    );

    observer.observe(section);
    return () => observer.disconnect();
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion) setValues(FINAL_VALUES);
  }, [reducedMotion]);

  useEffect(() => {
    if (reducedMotion || !visible) return;

    let cancelled = false;
    let frame = 0;
    let pauseTimer = 0;

    const updateValue = (tone: Tone, value: number) => {
      setValues((current) => ({ ...current, [tone]: value }));
    };

    const runStage = (index: number) => {
      if (cancelled) return;

      if (index >= STAGES.length) {
        pauseTimer = window.setTimeout(() => {
          if (cancelled) return;
          setValues(EMPTY_VALUES);
          runStage(0);
        }, PAUSE_MS);
        return;
      }

      const stage = STAGES[index];
      const start = performance.now();

      const tick = (now: number) => {
        if (cancelled) return;

        const progress = Math.min(1, Math.max(0, (now - start) / stage.duration));
        updateValue(stage.tone, stage.target * easeOut(progress));

        if (progress < 1) {
          frame = window.requestAnimationFrame(tick);
          return;
        }

        updateValue(stage.tone, stage.target);
        runStage(index + 1);
      };

      frame = window.requestAnimationFrame(tick);
    };

    setValues(EMPTY_VALUES);
    runStage(0);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(frame);
      window.clearTimeout(pauseTimer);
    };
  }, [visible, reducedMotion]);

  const fillWidth = (tone: Tone) => {
    const stage = STAGES.find((item) => item.tone === tone);
    return `${stage ? Math.min(100, (values[tone] / stage.target) * 100) : 100}%`;
  };

  return (
    <section
      ref={sectionRef}
      id="growth"
      className="relative scroll-mt-24 overflow-hidden border-b border-slate-200 bg-white py-20 sm:py-28"
    >
      <div
        aria-hidden="true"
        className="ihub-growth-glow ihub-growth-glow--orange pointer-events-none absolute -top-32 right-1/4 h-80 w-80 rounded-full"
      />
      <div
        aria-hidden="true"
        className="ihub-growth-glow ihub-growth-glow--indigo pointer-events-none absolute -bottom-32 left-1/4 h-80 w-80 rounded-full"
      />

      <div className={`${CONTAINER} relative z-10`}>
        <div className="mb-12 grid grid-cols-1 items-center gap-8 lg:grid-cols-12 lg:gap-12">
          <div className="lp-reveal lg:col-span-6">
            <h2 className="font-heading text-3xl font-extrabold leading-[1.12] tracking-tight text-slate-900 text-balance sm:text-4xl lg:text-5xl">
              Competencies are built by doing,{' '}
              <br className="hidden sm:inline" />
              <span className="bg-gradient-to-r from-sky-400 via-indigo-400 to-[#ff671f] bg-clip-text text-transparent">
                not just by learning
              </span>
            </h2>
          </div>
          <p className="lp-reveal text-base leading-relaxed text-slate-600 sm:text-lg lg:col-span-6">
            Growth follows the 3Es: Experience, Exposure and Education. Here is
            how I2HUB thinks about building real capability for students,
            researchers, mentors and builders across India.
          </p>
        </div>

        <div className="lp-reveal rounded-3xl border border-slate-200 bg-white/70 p-6 shadow-xl shadow-slate-900/5 backdrop-blur-xl sm:p-8">
          <div className="text-center">
            <h3 className="font-heading text-xl font-extrabold tracking-tight text-slate-900 text-balance sm:text-2xl">
              The 70-20-10 Rule: The 3Es of Competency Growth
            </h3>
            <p className="mx-auto mt-3 max-w-3xl text-sm leading-relaxed text-slate-600 text-balance sm:text-base">
              Courses alone do not build competence. Most of what makes someone capable comes from real work, from learning through people, and only a smaller share from structured training.
            </p>
          </div>

          <div
            className="mt-5 flex h-4 w-full overflow-hidden rounded-full border border-slate-200 bg-slate-100 p-1 sm:h-5"
            role="img"
            aria-label="The 70-20-10 rule: 70 percent experience, 20 percent exposure, 10 percent education"
          >
            {GROWTH_3E.map((e) => (
              <span
                key={e.name}
                style={{ width: `${e.share}%` }}
                className={`ihub-growth-track ihub-growth-track--${e.tone}`}
              >
                <span
                  style={{ width: fillWidth(e.tone) }}
                  className={`ihub-growth-fill ihub-growth-fill--${e.tone}`}
                />
              </span>
            ))}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2 px-1 font-mono text-[11px] text-slate-500 sm:text-xs xl:grid-cols-[70fr_20fr_10fr] xl:gap-0">
            {GROWTH_3E.map((e) => (
              <div
                key={e.name}
                className={`ihub-growth-${e.tone} flex min-w-0 items-center gap-1.5 font-semibold leading-tight xl:whitespace-nowrap`}
              >
                <span
                  aria-hidden="true"
                  className="h-1.5 w-1.5 shrink-0 rounded-full bg-current"
                />
                <span>
                  {e.share}% {e.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-10 md:grid-cols-3 lg:gap-14">
          {GROWTH_3E.map((e) => (
            <article key={e.name} className="lp-reveal space-y-4">
              <p
                className={`ihub-growth-${e.tone} font-mono text-5xl font-black tracking-tight sm:text-6xl`}
              >
                {Math.round(values[e.tone])}%
              </p>
              <h3 className="font-heading text-2xl font-extrabold tracking-tight text-slate-900">
                <span
                  className={`ihub-growth-${e.tone} block font-mono text-xs font-bold uppercase tracking-widest`}
                >
                  {e.name}
                </span>
                <span className="mt-2 block">{e.title}</span>
              </h3>
              <p className="text-sm leading-relaxed text-slate-600 sm:text-base">
                {e.description}
              </p>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
