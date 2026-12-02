'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import type { AnimationItem } from 'lottie-web';
import { BASE_PATH } from '@/shared/utils/basePath';
import {
  EARTH,
  GLYPHS,
  NEBULAE,
  OPPORTUNITY_ICONS,
  PARTICLES,
  STAGE,
  TN_DOTS,
  TN_DOT_STYLES,
  TN_FRAME,
  TRAILS,
} from './uploadJourneyGeometry';
import { REST_TIME, buildJourneyTimeline, type JourneyElements } from './uploadJourneyTimeline';
import './upload-journey.css';

/* ------------------------------------------------------------------ */
/* Editable content                                                    */
/* ------------------------------------------------------------------ */

const SECTION_TITLE = 'From idea to opportunity';
const SECTION_SUMMARY =
  'An innovation document uploads, is verified and protected with recorded ownership, patent readiness and NDA protection, then connects to internships, startup funding, industry challenges and shared lab resources.';

const STAGE_TITLES = [
  {
    marker: '01  /  UPLOAD',
    headline: 'Showcase your innovation',
    description: 'Students, researchers, and early startups publish a project, thesis, or prototype—building a verified portfolio on the hub.',
  },
  {
    marker: '02  /  PROTECT & VERIFY',
    headline: 'Protect & verify ownership',
    description: 'Timestamped ownership goes on record with AI verification. Mark IP as Open, Patent-Ready, or Patented behind built-in NDAs.',
  },
  {
    marker: '03  /  CONNECT',
    headline: 'Scale with industry & capital',
    description: 'Connect directly with industry experts, mentors, startups, and business leaders for funding, mentorship, shared labs, and commercialization.',
  },
];

const DOCUMENT = {
  category: 'Intellectual property',
  fileType: 'PDF',
  fileName: 'IIHub_Future_Innovation.pdf',
  fileSize: '4.8 MB',
  uploadLabel: 'Uploading your idea',
};

const PROOFS = ['Ownership recorded', 'Ready to patent', 'NDA protected'];

type OpportunityKey = keyof typeof OPPORTUNITY_ICONS;

/** Order matters: it is the order the timeline reveals them in. */
const OPPORTUNITIES: { key: OpportunityKey; label: string; color: string; glow: string }[] = [
  { key: 'internships', label: 'Internships', color: '#65dfff', glow: 'rgba(101, 223, 255, 0.5)' },
  { key: 'funding', label: 'Startup Funding', color: '#a897ff', glow: 'rgba(168, 151, 255, 0.5)' },
  { key: 'industry', label: 'Industry Challenges', color: '#65e4cc', glow: 'rgba(101, 228, 204, 0.5)' },
  { key: 'lab', label: 'Shared Lab Resources', color: '#65dfff', glow: 'rgba(101, 223, 255, 0.5)' },
];

/* ------------------------------------------------------------------ */
/* Artwork prepared once                                               */
/* ------------------------------------------------------------------ */

/** Dots that pulse together share a <g>, so ~250 groups animate instead of 973 dots. */
const DOT_GROUPS = (() => {
  const groups = new Map<string, { style: number; start: number; dots: (readonly [number, number])[] }>();
  for (const [cx, cy, style, start] of TN_DOTS) {
    const key = `${style}:${start.toFixed(2)}`;
    let group = groups.get(key);
    if (!group) {
      group = { style, start, dots: [] };
      groups.set(key, group);
    }
    group.dots.push([cx, cy]);
  }
  return Array.from(groups.values());
})();

const COUNTRY_PATHS = Object.entries(EARTH.countries);

/** Figma layer blur radius ~ 2 x SVG stdDeviation. */
const SCATTER_BLUR = 19;
const ATMOSPHERE_BLUR = 6;

/** Stage widths below this use the stacked mobile layout (see CSS). */
const MOBILE_MAX = 767.98;
/** Smallest scale for the foreground cluster on tablets, keeps text legible. */
const MIN_CLUSTER_SCALE = 0.5;

/* ------------------------------------------------------------------ */
/* Component                                                           */
/* ------------------------------------------------------------------ */

type UploadJourneyProps = {
  /** Render a single paused frame at this time (seconds) instead of playing. */
  staticTime?: number;
};

export default function UploadJourney({ staticTime }: UploadJourneyProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const verificationAnimationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = verificationAnimationRef.current;
    if (!container) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let animation: AnimationItem | undefined;
    let cancelled = false;
    let loaded = false;
    let direction: 1 | -1 = 1;

    const applyMotion = () => {
      if (!animation || !loaded) return;
      if (motion.matches) {
        animation.goToAndStop(animation.totalFrames - 1, true);
      } else {
        animation.play();
      }
    };
    const onDataFailed = () => console.error('Failed to load the verification animation.');
    const onComplete = () => {
      if (!animation || motion.matches) return;
      direction = direction === 1 ? -1 : 1;
      animation.setDirection(direction);
      animation.play();
    };

    motion.addEventListener('change', applyMotion);
    import('lottie-web')
      .then(({ default: lottie }) => {
        if (cancelled) return;
        animation = lottie.loadAnimation({
          container,
          renderer: 'svg',
          loop: false,
          autoplay: false,
          path: `${BASE_PATH}/animations/verified-badge.json`,
          rendererSettings: {
            preserveAspectRatio: 'xMidYMid meet',
            progressiveLoad: true,
            hideOnTransparent: true,
          },
        });
        animation.setSpeed(0.65);
        animation.addEventListener('data_failed', onDataFailed);
        animation.addEventListener('complete', onComplete);
        animation.addEventListener('DOMLoaded', () => {
          loaded = true;
          applyMotion();
        });
      })
      .catch((error: unknown) => console.error('Failed to initialize the verification animation.', error));

    return () => {
      cancelled = true;
      motion.removeEventListener('change', applyMotion);
      animation?.destroy();
    };
  }, []);

  // Scale the Figma-pixel cluster to the stage width.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const width = stage.clientWidth;
      const k = width > MOBILE_MAX ? Math.max(width / STAGE.width, MIN_CLUSTER_SCALE) : 1;
      stage.style.setProperty('--uj-k', k.toFixed(4));
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  // Build and drive the 18-second timeline.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const all = (name: string) => Array.from(stage.querySelectorAll(`[data-uj="${name}"]`));
    const one = (name: string) => stage.querySelector(`[data-uj="${name}"]`);

    const required = {
      panel: one('panel'),
      uploadState: one('upload-state'),
      progressFill: one('progress-fill'),
      counter: one('counter'),
      counterValue: one('counter-value'),
      scan: one('scan'),
      verifiedState: one('verified'),
      tnMap: one('tn-map'),
      scattering: one('scattering'),
      softAtmosphere: one('soft-atmosphere'),
    };
    const lights = all('travelling-light');
    if (Object.values(required).some((value) => !value) || lights.length !== 2) return;

    const elements: JourneyElements = {
      ...(required as { [K in keyof typeof required]: NonNullable<(typeof required)[K]> }),
      stageTitles: all('stage-title'),
      proofs: all('proof'),
      trails: all('trail'),
      opportunities: all('opportunity'),
      dotGroups: all('dot-group'),
      driftingParticles: all('drifting-particle'),
      travellingLights: [lights[0], lights[1]],
    };

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let tl = buildJourneyTimeline(elements);
    let visible = false;

    const apply = () => {
      if (staticTime !== undefined) {
        tl.pause(staticTime);
      } else if (motion.matches) {
        tl.pause(REST_TIME);
      } else if (visible) {
        tl.play();
      } else {
        tl.pause();
      }
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        apply();
      },
      { threshold: 0.15 },
    );
    observer.observe(stage);

    const onMotionChange = () => {
      tl.revert();
      tl = buildJourneyTimeline(elements);
      apply();
    };
    motion.addEventListener('change', onMotionChange);
    apply();

    return () => {
      observer.disconnect();
      motion.removeEventListener('change', onMotionChange);
      tl.revert();
    };
  }, [staticTime]);

  return (
    <section id="why" aria-labelledby="uj-title" className="uj-section scroll-mt-24">
      <h2 id="uj-title" className="sr-only">
        {SECTION_TITLE}
      </h2>
      <p className="sr-only">{SECTION_SUMMARY}</p>

      <div ref={stageRef} className="uj-stage">
        <Backdrop />

        <div className="uj-cluster">
          <TamilNaduMap />

          <div className="uj-titles">
            {STAGE_TITLES.map((title, i) => (
              <p key={title.marker} className="uj-title" data-uj="stage-title" style={i ? { opacity: 0 } : undefined}>
                <span className="uj-title-marker">{title.marker}</span>
                <span className="uj-title-headline">{title.headline}</span>
                {title.description && <span className="uj-title-description">{title.description}</span>}
              </p>
            ))}
          </div>

          <svg className="uj-trails" viewBox={`0 0 ${STAGE.width} ${STAGE.height}`} aria-hidden="true" focusable="false">
            <g filter="url(#uj-soft-glow)">
              {OPPORTUNITIES.map(({ key, color }) => (
                <path
                  key={key}
                  data-uj="trail"
                  className="uj-trail"
                  d={TRAILS[key]}
                  pathLength={1}
                  stroke={color}
                  strokeOpacity={0.7}
                />
              ))}
            </g>
          </svg>

          <div className="uj-panel-anchor">
            <div className="uj-panel" data-uj="panel">
              <span className="uj-glass-highlight" aria-hidden="true" />
              <p className="uj-category">{DOCUMENT.category}</p>

              <div className="uj-doc">
                <span className="uj-doc-tile" aria-hidden="true">
                  <svg viewBox="0 0 33 46" focusable="false">
                    <path className="uj-stroke" d={GLYPHS.pdfPage} stroke="#6bcfff" strokeWidth={1.8} />
                  </svg>
                  <span className="uj-doc-glyph">{DOCUMENT.fileType}</span>
                </span>
                <div className="uj-doc-text">
                  <p className="uj-doc-name">{DOCUMENT.fileName}</p>
                  <p className="uj-doc-size">{DOCUMENT.fileSize}</p>
                </div>
              </div>

              <div className="uj-divider" aria-hidden="true" />

              <div className="uj-status">
                <div data-uj="upload-state">
                  <div className="uj-upload-row">
                    <span className="uj-upload-label">{DOCUMENT.uploadLabel}</span>
                    <span className="uj-counter" data-uj="counter" aria-hidden="true">
                      <span data-uj="counter-value">0</span>%
                    </span>
                  </div>
                  <div className="uj-progress-rail" aria-hidden="true">
                    <div className="uj-progress-fill" data-uj="progress-fill" />
                  </div>
                </div>

                <div className="uj-verified" data-uj="verified">
                  <div ref={verificationAnimationRef} className="uj-verification-animation" role="img" aria-label="Ownership verification" />
                </div>
              </div>

              <span className="uj-scan" data-uj="scan" aria-hidden="true" />
            </div>
          </div>

          <ul className="uj-proofs">
            {PROOFS.map((proof) => (
              <li key={proof} className="uj-proof" data-uj="proof">
                <svg viewBox="0 0 11 9" aria-hidden="true" focusable="false">
                  <path className="uj-stroke" d={GLYPHS.tick} stroke="#62e8cc" strokeWidth={1.5} />
                </svg>
                {proof}
              </li>
            ))}
          </ul>

          <ul className="uj-opps">
            {OPPORTUNITIES.map(({ key, label, color, glow }) => (
              <li
                key={key}
                className={`uj-opp uj-opp--${key}`}
                data-uj="opportunity"
                style={{ '--uj-glow': glow, color } as CSSProperties}
              >
                <svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">
                  <path className="uj-stroke" d={OPPORTUNITY_ICONS[key]} strokeWidth={2.5} />
                </svg>
                <span className="uj-opp-label">{label}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Artwork                                                             */
/* ------------------------------------------------------------------ */

function TamilNaduMap() {
  return (
    <svg
      className="uj-tn"
      data-uj="tn-map"
      viewBox={`0 0 ${TN_FRAME.width} ${TN_FRAME.height}`}
      style={{ opacity: 0.85 }}
      aria-hidden="true"
      focusable="false"
    >
      {DOT_GROUPS.map((group) => {
        const style = TN_DOT_STYLES[group.style];
        return (
          <g
            key={`${group.style}:${group.start}`}
            data-uj="dot-group"
            data-style={group.style}
            data-start={group.start}
            fill={style.fill}
            opacity={style.base}
          >
            {group.dots.map(([cx, cy]) => (
              <circle key={`${cx}:${cy}`} cx={cx} cy={cy} r={style.r} />
            ))}
          </g>
        );
      })}
    </svg>
  );
}

function Backdrop() {
  const { scattering, ocean, coastline, countryStyle, limb, softAtmosphere, rim, highlight, travellingLight } = EARTH;
  return (
    <svg
      className="uj-backdrop"
      viewBox={`0 0 ${STAGE.width} ${STAGE.height}`}
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        {NEBULAE.map((nebula, i) => (
          <radialGradient key={nebula.name} id={`uj-nebula-${i}`}>
            <stop offset="0" stopColor={nebula.color} stopOpacity={nebula.opacity} />
            <stop offset="1" stopColor={nebula.color} stopOpacity={0} />
          </radialGradient>
        ))}
        <linearGradient id="uj-ocean" gradientUnits="userSpaceOnUse" x1="0" y1="680" x2="0" y2="1400">
          {ocean.stops.map(([offset, color, opacity]) => (
            <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
          ))}
        </linearGradient>
        <linearGradient id="uj-limb" gradientUnits="userSpaceOnUse" x1="0" y1="680" x2="0" y2="1400">
          {limb.stops.map(([offset, color, opacity]) => (
            <stop key={offset} offset={offset} stopColor={color} stopOpacity={opacity} />
          ))}
        </linearGradient>
        {/* Softens the hard eastern cut of the source landmass (x = 1729). */}
        <linearGradient id="uj-land-fade" gradientUnits="userSpaceOnUse" x1="1530" y1="0" x2="1729" y2="0">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id="uj-land-mask" maskUnits="userSpaceOnUse" x="0" y="0" width={STAGE.width} height={STAGE.height}>
          <rect width={STAGE.width} height={STAGE.height} fill="url(#uj-land-fade)" />
        </mask>
        <filter id="uj-scatter-blur" filterUnits="userSpaceOnUse" x="-300" y="400" width="2520" height="900">
          <feGaussianBlur stdDeviation={SCATTER_BLUR} />
        </filter>
        <filter id="uj-atmosphere-blur" filterUnits="userSpaceOnUse" x="-300" y="500" width="2520" height="800">
          <feGaussianBlur stdDeviation={ATMOSPHERE_BLUR} />
        </filter>
        <filter id="uj-light-glow" filterUnits="userSpaceOnUse" x="-300" y="500" width="2520" height="800">
          <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#49dfff" floodOpacity="0.55" />
        </filter>
        <filter id="uj-soft-glow" filterUnits="userSpaceOnUse" x="0" y="0" width={STAGE.width} height={STAGE.height}>
          <feGaussianBlur in="SourceGraphic" stdDeviation="5" result="blur" />
          <feComponentTransfer in="blur" result="glow">
            <feFuncA type="linear" slope="0.45" />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="glow" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Space */}
      {NEBULAE.map((nebula, i) => (
        <ellipse key={nebula.name} cx={nebula.cx} cy={nebula.cy} rx={nebula.rx} ry={nebula.ry} fill={`url(#uj-nebula-${i})`} />
      ))}
      {PARTICLES.map(([cx, cy, r, fill, opacity, drifts]) => (
        <circle
          key={`${cx}:${cy}`}
          data-uj={drifts ? 'drifting-particle' : undefined}
          cx={cx}
          cy={cy}
          r={r}
          fill={fill}
          fillOpacity={opacity}
        />
      ))}

      {/* Earth */}
      <path
        data-uj="scattering"
        d={scattering.d}
        fill="none"
        stroke={scattering.color}
        strokeOpacity={scattering.opacity}
        strokeWidth={scattering.width}
        strokeLinecap="round"
        filter="url(#uj-scatter-blur)"
        opacity={0.7}
      />
      <path d={ocean.d} fill="url(#uj-ocean)" />
      <g mask="url(#uj-land-mask)">
        <path
          d={coastline.d}
          fill={coastline.fill}
          stroke={coastline.stroke}
          strokeOpacity={coastline.strokeOpacity}
          strokeWidth={coastline.width}
          strokeLinejoin="round"
        />
        <g fill="none" stroke={countryStyle.color} strokeOpacity={countryStyle.opacity} strokeWidth={countryStyle.width} strokeLinejoin="round">
          {COUNTRY_PATHS.map(([name, d]) => (
            <path key={name} d={d} data-country={name} />
          ))}
        </g>
      </g>
      <path d={limb.d} fill="url(#uj-limb)" />
      <path
        data-uj="soft-atmosphere"
        d={softAtmosphere.d}
        fill="none"
        stroke={softAtmosphere.color}
        strokeOpacity={softAtmosphere.opacity}
        strokeWidth={softAtmosphere.width}
        strokeLinecap="round"
        filter="url(#uj-atmosphere-blur)"
        opacity={0.7}
      />
      {[rim, highlight].map((arc) => (
        <path
          key={arc.width}
          d={arc.d}
          fill="none"
          stroke={arc.color}
          strokeOpacity={arc.opacity}
          strokeWidth={arc.width}
          strokeLinecap="round"
        />
      ))}
      {[0, 1].map((i) => (
        <path
          key={i}
          data-uj="travelling-light"
          d={travellingLight.d}
          pathLength={1}
          fill="none"
          stroke={travellingLight.color}
          strokeOpacity={travellingLight.opacity}
          strokeWidth={travellingLight.width}
          strokeLinecap="round"
          strokeDasharray="0.06 2"
          filter="url(#uj-light-glow)"
          opacity={0}
        />
      ))}
    </svg>
  );
}
