import { PILLARS } from './content';

/**
 * The "Single Ecosystem Network" (FRD FR-2.1): seven pillars around one core.
 * Drawn as SVG so it scales cleanly. Below the `lg` breakpoint the page hides
 * it and shows the pillars as a plain list instead (FR-2.4), because the
 * labels would be too small to read on a phone.
 */

const SIZE = 560;
const CENTRE = SIZE / 2;
const RING = 205;
const NODE_W = 156;
const NODE_H = 36;

const INK = '#101318';
const SAFFRON = '#B45F06';
const COLOURS = [INK, INK, INK, INK, INK, INK, INK] as const;

const nodes = PILLARS.map((pillar, i) => {
  const angle = ((-90 + (360 / PILLARS.length) * i) * Math.PI) / 180;
  return {
    name: pillar.name,
    colour: COLOURS[i],
    number: i + 1,
    x: CENTRE + RING * Math.cos(angle),
    y: CENTRE + RING * Math.sin(angle),
  };
});

export default function EcosystemMap() {
  const names = PILLARS.map((p) => p.name).join(', ');

  return (
    <svg
      viewBox={`0 0 ${SIZE} ${SIZE}`}
      role="img"
      aria-label={`The IIHub ecosystem: your verified project at the centre, connected to ${names}.`}
      className="h-auto w-full"
    >
      <defs>
        <radialGradient id="map-core" cx="50%" cy="40%" r="70%">
          <stop offset="0%" stopColor="#262B35" />
          <stop offset="100%" stopColor="#101318" />
        </radialGradient>
      </defs>

      {/* Soft rings, one slowly turning (disabled for reduced motion). */}
      <circle cx={CENTRE} cy={CENTRE} r={RING} fill="none" stroke="#101318" strokeOpacity="0.14" />
      <g className="iihub-orbit">
        <circle
          cx={CENTRE}
          cy={CENTRE}
          r={RING - 38}
          fill="none"
          stroke="#E07B16"
          strokeOpacity="0.7"
          strokeWidth="1.5"
          strokeDasharray="3 9"
          strokeLinecap="round"
        />
      </g>
      <circle cx={CENTRE} cy={CENTRE} r={112} fill="none" stroke="#101318" strokeOpacity="0.1" />

      {/* Spokes from the core to each pillar. */}
      {nodes.map((n) => (
        <line
          key={`spoke-${n.name}`}
          x1={CENTRE}
          y1={CENTRE}
          x2={n.x}
          y2={n.y}
          stroke={n.colour}
          strokeOpacity="0.22"
          strokeWidth="1"
        />
      ))}

      {/* Core. */}
      <circle cx={CENTRE} cy={CENTRE} r={84} fill="#E07B16" fillOpacity="0.16" />
      <circle cx={CENTRE} cy={CENTRE} r={70} fill="url(#map-core)" />
      <text
        x={CENTRE}
        y={CENTRE - 6}
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill="#FFFFFF"
        className="font-heading"
      >
        Your verified
      </text>
      <text
        x={CENTRE}
        y={CENTRE + 14}
        textAnchor="middle"
        fontSize="15"
        fontWeight="700"
        fill="#F29A38"
        className="font-heading"
      >
        project
      </text>

      {/* Pillars. */}
      {nodes.map((n) => (
        <g key={n.name}>
          <rect
            x={n.x - NODE_W / 2}
            y={n.y - NODE_H / 2}
            width={NODE_W}
            height={NODE_H}
            rx={NODE_H / 2}
            fill="#FFFFFF"
            stroke={n.colour}
            strokeOpacity="0.35"
            strokeWidth="1"
          />
          <circle cx={n.x - NODE_W / 2 + 18} cy={n.y} r={11} fill={SAFFRON} />
          <text
            x={n.x - NODE_W / 2 + 18}
            y={n.y + 4}
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#FFFFFF"
          >
            {n.number}
          </text>
          <text
            x={n.x - NODE_W / 2 + 36}
            y={n.y + 4.5}
            fontSize="13"
            fontWeight="600"
            fill="#101318"
          >
            {n.name}
          </text>
        </g>
      ))}
    </svg>
  );
}
