'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';

import { BASE_PATH } from '@/shared/utils/basePath';

import { PILLARS } from './content';
import { Icon, type IconName } from './icons';

const PILLAR_STYLES = {
  Research: { icon: 'flask', accent: '#a5b4fc' },
  Innovation: { icon: 'lightbulb', accent: '#fbbf24' },
  Entrepreneurship: { icon: 'rocket', accent: '#fb923c' },
  Mentorship: { icon: 'users', accent: '#c084fc' },
  Infrastructure: { icon: 'building2', accent: '#38bdf8' },
  Employment: { icon: 'briefcase', accent: '#34d399' },
  Funding: { icon: 'wallet', accent: '#fb7185' },
} as const satisfies Record<
  (typeof PILLARS)[number]['name'],
  { icon: IconName; accent: string }
>;

const nodes = PILLARS.map((pillar, index) => {
  const angle = -90 + (360 / PILLARS.length) * index;
  const radians = (angle * Math.PI) / 180;

  return {
    name: pillar.name,
    icon: PILLAR_STYLES[pillar.name].icon,
    accent: PILLAR_STYLES[pillar.name].accent,
    angle,
    x: Math.cos(radians),
    y: Math.sin(radians),
    delay: 0.08 + index * 0.09,
  };
});

type EcosystemPhase = 'hidden' | 'entering' | 'visible' | 'exiting';

const ENTER_COMPLETE_MS = 1350;
const EXIT_COMPLETE_MS = 500;

export default function EcosystemMap() {
  const stageRef = useRef<HTMLDivElement>(null);
  const inViewRef = useRef(false);
  const enterTimer = useRef(0);
  const exitTimer = useRef(0);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [phase, setPhase] = useState<EcosystemPhase>('hidden');
  const names = PILLARS.map((pillar) => pillar.name).join(', ');

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!media) return;
    const update = () => setPrefersReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (prefersReducedMotion) {
      window.clearTimeout(enterTimer.current);
      window.clearTimeout(exitTimer.current);
      setPhase('visible');
      return;
    }

    if (inViewRef.current) {
      setPhase((current) => (current === 'hidden' || current === 'exiting' ? 'entering' : current));
    } else {
      setPhase((current) => (current === 'visible' ? 'exiting' : 'hidden'));
    }
  }, [prefersReducedMotion]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    if (prefersReducedMotion) {
      inViewRef.current = true;
      return;
    }

    if (!('IntersectionObserver' in window)) {
      inViewRef.current = true;
      setPhase('entering');
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        const isVisible = Boolean(entry?.isIntersecting);
        inViewRef.current = isVisible;
        if (isVisible) {
          window.clearTimeout(exitTimer.current);
          setPhase((current) => (current === 'hidden' || current === 'exiting' ? 'entering' : current));
        } else {
          window.clearTimeout(enterTimer.current);
          setPhase((current) => (current === 'entering' || current === 'visible' ? 'exiting' : current));
        }
      },
      { threshold: 0.15 },
    );
    observer.observe(stage);
    return () => {
      observer.disconnect();
      window.clearTimeout(enterTimer.current);
      window.clearTimeout(exitTimer.current);
    };
  }, [prefersReducedMotion]);

  useEffect(() => {
    if (prefersReducedMotion) return;

    if (phase === 'entering') {
      enterTimer.current = window.setTimeout(() => setPhase('visible'), ENTER_COMPLETE_MS);
      return () => window.clearTimeout(enterTimer.current);
    }

    if (phase === 'exiting') {
      exitTimer.current = window.setTimeout(() => setPhase('hidden'), EXIT_COMPLETE_MS);
      return () => window.clearTimeout(exitTimer.current);
    }
  }, [phase, prefersReducedMotion]);

  return (
    <div
      ref={stageRef}
      data-phase={phase}
      data-reduced-motion={prefersReducedMotion ? 'true' : 'false'}
      className="ihub-ecosystem-orbit-stage"
      role="img"
      aria-label={`IIHub at the centre, connected to seven ecosystem pillars: ${names}.`}
    >
      <div className="ihub-ecosystem-orbit-grid" aria-hidden="true" />

      <svg
        className="ihub-ecosystem-orbit-rings"
        viewBox="0 0 100 100"
        aria-hidden="true"
        focusable="false"
      >
        <circle className="ihub-ecosystem-orbit-ring ihub-ecosystem-orbit-ring--outer" cx="50" cy="50" r="43" />
        <circle className="ihub-ecosystem-orbit-ring ihub-ecosystem-orbit-ring--middle" cx="50" cy="50" r="34" />
        <circle className="ihub-ecosystem-orbit-ring ihub-ecosystem-orbit-ring--inner" cx="50" cy="50" r="22" />
      </svg>

      <div className="ihub-ecosystem-orbit-particle ihub-ecosystem-orbit-particle--one" aria-hidden="true">
        <span />
      </div>
      <div className="ihub-ecosystem-orbit-particle ihub-ecosystem-orbit-particle--two" aria-hidden="true">
        <span />
      </div>
      <div className="ihub-ecosystem-orbit-particle ihub-ecosystem-orbit-particle--three" aria-hidden="true">
        <span />
      </div>

      <div className="ihub-ecosystem-orbit-hub" aria-hidden="true">
        <div className="ihub-ecosystem-orbit-hub-ring" />
        <div className="ihub-ecosystem-orbit-hub-core">
          <img
            className="ihub-ecosystem-orbit-logo"
            src={`${BASE_PATH}/india-map-hero/logo-hub.png`}
            alt=""
            width={495}
            height={225}
          />
        </div>
      </div>

      <div className="ihub-ecosystem-orbit-rotor">
        {nodes.map((node) => (
          <span
            key={`connector-${node.name}`}
            className="ihub-ecosystem-orbit-connector"
            style={
              {
                '--ihub-ecosystem-orbit-angle': `${node.angle}deg`,
                '--ihub-ecosystem-orbit-accent': node.accent,
              } as CSSProperties
            }
            aria-hidden="true"
          />
        ))}

        {nodes.map((node) => (
          <div
            key={node.name}
            className="ihub-ecosystem-orbit-node"
            style={
              {
                '--ihub-ecosystem-orbit-x': node.x,
                '--ihub-ecosystem-orbit-y': node.y,
                '--ihub-ecosystem-orbit-delay': `${node.delay}s`,
                '--ihub-ecosystem-orbit-accent': node.accent,
              } as CSSProperties
            }
          >
            <div className="ihub-ecosystem-orbit-node-counter">
              <div className="ihub-ecosystem-orbit-node-card">
                <div className="ihub-ecosystem-orbit-node-card-inner">
                  <span className="ihub-ecosystem-orbit-node-icon">
                    <Icon name={node.icon} className="ihub-ecosystem-orbit-icon" />
                  </span>
                  <span className="ihub-ecosystem-orbit-node-label">{node.name}</span>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
