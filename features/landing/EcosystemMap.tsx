import type { CSSProperties } from 'react';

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

export default function EcosystemMap() {
  const names = PILLARS.map((pillar) => pillar.name).join(', ');

  return (
    <div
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
