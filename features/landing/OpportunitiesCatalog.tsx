'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';

type CatalogCard = {
  title: string;
  kicker: string;
  description: string;
  accent: string;
  hover: string;
};

const CARDS: CatalogCard[] = [
  {
    title: 'UG STEM Project',
    kicker: 'Undergraduate Innovation',
    description:
      'Capstone engineering prototypes, applied lab experiments, and hardware builds ready for peer and mentor evaluation.',
    accent: 'text-[#FF671F]',
    hover: 'group-hover:text-[#FF671F]',
  },
  {
    title: 'PG Project',
    kicker: 'Postgraduate Research',
    description:
      'Advanced dissertations, domain-specialized deep-tech implementations, and multi-disciplinary systems.',
    accent: 'text-amber-500',
    hover: 'group-hover:text-amber-500',
  },
  {
    title: 'Thesis',
    kicker: 'Academic Benchmark',
    description:
      "Rigorous doctoral and master's dissertations anchored with academic citations and cryptographic provenance.",
    accent: 'text-emerald-500',
    hover: 'group-hover:text-emerald-500',
  },
  {
    title: 'Research Paper',
    kicker: 'Peer-Reviewed Discoveries',
    description:
      'Published findings, pre-prints, and breakthrough scientific papers open to citations, syndication, and R&D licensing.',
    accent: 'text-blue-500',
    hover: 'group-hover:text-blue-500',
  },
  {
    title: 'Startup Idea',
    kicker: 'Early-Stage Spark',
    description:
      'Validated conceptual models, market hypotheses, and problem-solving architectures seeking early collaborators.',
    accent: 'text-[#FF671F]',
    hover: 'group-hover:text-[#FF671F]',
  },
  {
    title: 'Startup Venture',
    kicker: 'Incorporated Deep-Tech',
    description:
      'Active entities with functional MVPs, traction metrics, capitalization structures, and pilot enterprise deployments.',
    accent: 'text-teal-500',
    hover: 'group-hover:text-teal-500',
  },
  {
    title: 'Problem Statement',
    kicker: 'Industry & National R&D',
    description:
      'Real-world operational challenges published by enterprises, defense hubs, and PSUs seeking innovative solutions.',
    accent: 'text-indigo-500',
    hover: 'group-hover:text-indigo-500',
  },
  {
    title: 'Internship Opening',
    kicker: 'Hands-On Experience',
    description:
      'Dedicated student and scholar roles in high-growth deep-tech ventures, premier research labs, and incubators.',
    accent: 'text-teal-500',
    hover: 'group-hover:text-teal-500',
  },
  {
    title: 'Job Opening',
    kicker: 'Career Opportunities',
    description:
      'High-impact engineering, scientific, and leadership positions across funded startups and sovereign R&D institutions.',
    accent: 'text-blue-500',
    hover: 'group-hover:text-blue-500',
  },
  {
    title: 'Freelance Gig',
    kicker: 'Specialized Deliverables',
    description:
      'Contractual missions for rapid CAD modeling, algorithmic optimization, synthesis, and prototyping.',
    accent: 'text-amber-500',
    hover: 'group-hover:text-amber-500',
  },
  {
    title: 'Mentor Opportunity',
    kicker: 'Strategic Advisory',
    description:
      'Hands-on guidance pairings with Tier-1 scientists, venture partners, and seasoned technical founders.',
    accent: 'text-indigo-500',
    hover: 'group-hover:text-indigo-500',
  },
  {
    title: 'Hackathon',
    kicker: 'Competitive Sprint',
    description:
      'Fast-paced innovation sprints tackling national priorities, dual-use technologies, and web-scale infrastructure.',
    accent: 'text-rose-500',
    hover: 'group-hover:text-rose-500',
  },
  {
    title: 'Challenge / Competition',
    kicker: 'Sovereign Prizes',
    description:
      'Grand innovation prize competitions with milestone-based rewards and direct government sandbox access.',
    accent: 'text-amber-500',
    hover: 'group-hover:text-amber-500',
  },
  {
    title: 'Funding Opportunity',
    kicker: 'Capital Inflow',
    description:
      'Pre-seed grants, sovereign syndicate conduits, CSR innovation funding, and non-dilutive research capital.',
    accent: 'text-emerald-500',
    hover: 'group-hover:text-emerald-500',
  },
  {
    title: 'Lab Resource',
    kicker: 'Shared Infrastructure',
    description:
      'Bookable slots for certified clean rooms, supercomputing clusters, cryogenic chambers, and nanofab equipment.',
    accent: 'text-[#FF671F]',
    hover: 'group-hover:text-[#FF671F]',
  },
];

type CardPosition =
  | 'active'
  | 'near-prev'
  | 'near-next'
  | 'far-prev'
  | 'far-next'
  | 'hidden-prev'
  | 'hidden-next';

function getPosition(index: number, activeIndex: number): CardPosition {
  let diff = index - activeIndex;
  const half = CARDS.length / 2;

  while (diff > half) diff -= CARDS.length;
  while (diff < -half) diff += CARDS.length;

  if (diff === 0) return 'active';
  if (diff === 1) return 'near-next';
  if (diff === -1) return 'near-prev';
  if (diff === 2) return 'far-next';
  if (diff === -2) return 'far-prev';

  return diff > 0 ? 'hidden-next' : 'hidden-prev';
}

export default function OpportunitiesCatalog() {
  const sectionRef = useRef<HTMLElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [isInView, setIsInView] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [navigationTick, setNavigationTick] = useState(0);

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;

    const update = () => setPrefersReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || !('IntersectionObserver' in window)) {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.15 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (isHovered || prefersReducedMotion || !isInView) return;

    const timer = window.setInterval(() => {
      setActiveIndex((current) => (current + 1) % CARDS.length);
    }, 2800);

    return () => window.clearInterval(timer);
  }, [isHovered, isInView, prefersReducedMotion, navigationTick]);

  function goTo(index: number) {
    setActiveIndex((index + CARDS.length) % CARDS.length);
    setNavigationTick((tick) => tick + 1);
  }

  return (
    <section
      ref={sectionRef}
      id="posts"
      className="ihub-catalog relative scroll-mt-24 overflow-hidden py-20 sm:py-28"
      aria-labelledby="catalog-heading"
    >
      <div id="opportunities-catalog" className="mx-auto w-full max-w-6xl px-5 sm:px-8">
        <div className="mx-auto mb-12 max-w-3xl space-y-4 text-center">
          <p className="ihub-catalog-eyebrow text-sm font-bold uppercase tracking-[0.18em] sm:text-base">
            Catalog of Opportunities
          </p>
          <h2
            id="catalog-heading"
            className="font-heading text-3xl font-extrabold tracking-tight text-slate-900 text-balance sm:text-5xl"
          >
            What you can post
          </h2>
          <p className="text-base leading-7 text-slate-600 sm:text-lg">
            From early-stage prototypes and academic breakthroughs to funding
            calls and institutional infrastructure - publish, verify, and scale
            your contributions across India&apos;s innovation network.
          </p>
        </div>

        <div
          className="relative mx-auto w-full max-w-6xl"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => setIsHovered(false)}
        >
          <div className="ihub-catalog-viewport relative flex h-[370px] w-full items-center justify-center sm:h-[350px]">
            {CARDS.map((card, index) => {
              const position = getPosition(index, activeIndex);

              return (
                <button
                  key={card.title}
                  type="button"
                  data-position={position}
                  data-active={position === 'active' ? 'true' : undefined}
                  aria-label={`Show ${card.title} in the catalog`}
                  aria-current={position === 'active' ? 'true' : undefined}
                  tabIndex={
                    position === 'active' ||
                    position === 'near-next' ||
                    position === 'near-prev'
                      ? 0
                      : -1
                  }
                  onClick={() => goTo(index)}
                  className="ihub-catalog-card"
                >
                  <span className="ihub-catalog-surface group flex h-[310px] w-full flex-col justify-between rounded-2xl p-6 shadow-xl backdrop-blur-2xl sm:h-[300px] sm:p-7">
                    <span className="block">
                      <span
                        className={`block text-lg font-bold text-slate-900 transition-colors ${card.hover}`}
                      >
                        {card.title}
                      </span>
                      <span className="mt-0.5 mb-2.5 block text-xs font-semibold text-slate-500">
                        {card.kicker}
                      </span>
                      <span className="block text-xs leading-relaxed text-slate-600">
                        {card.description}
                      </span>
                    </span>
                    <span
                      className={`ihub-catalog-action mt-4 flex items-center gap-1 text-[11px] font-semibold ${card.accent}`}
                    >
                      <span>Explore Artifacts</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="pointer-events-none absolute inset-0 z-30">
            <button
              type="button"
              onClick={() => goTo(activeIndex - 1)}
              aria-label="Previous opportunity"
              className="ihub-catalog-control pointer-events-auto absolute top-[155px] -left-5 -translate-y-1/2 sm:top-[150px] sm:-left-8"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goTo(activeIndex + 1)}
              aria-label="Next opportunity"
              className="ihub-catalog-control pointer-events-auto absolute top-[155px] -right-5 -translate-y-1/2 sm:top-[150px] sm:-right-8"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
