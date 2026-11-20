import { PILLARS } from './content';

/**
 * The "Single Ecosystem Network" (FRD FR-2.1; the prototype's animated radial
 * diagram): seven pillars around one core. The animation lives in CSS (see
 * MOTION_CSS in LandingPage): the core pops in, pillars rise in one after the
 * other, spokes carry flowing dashes, a ring orbits and a soft pulse leaves the
 * core. All of it stops for people who ask for reduced motion.
 *
 * Below the `sm` breakpoint the labels would be too small, so the page shows
 * the plain numbered list instead (FR-2.4); this component is for `sm` and up.
 */

const SIZE = 560;
const CENTRE = SIZE / 2;
const RING = 205;
const NODE_W = 156;
const NODE_H = 38;

const nodes = PILLARS.map((pillar, i) => {
  const angle = ((-90 + (360 / PILLARS.length) * i) * Math.PI) / 180;
  return {
    name: pillar.name,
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
        <radialGradient id="map-core" cx="50%" cy="35%" r="75%">
          <stop offset="0%" stopColor="#4F46E5" />
          <stop offset="100%" stopColor="#0F172A" />
        </radialGradient>
      </defs>

      <circle cx={CENTRE} cy={CENTRE} r={RING} fill="none" stroke="#0F172A" strokeOpacity="0.08" />
      <circle cx={CENTRE} cy={CENTRE} r={116} fill="none" stroke="#0F172A" strokeOpacity="0.06" />
      <g className="lp-orbit">
        <circle
          cx={CENTRE}
          cy={CENTRE}
          r={RING - 40}
          fill="none"
          stroke="#FF9933"
          strokeOpacity="0.75"
          strokeWidth="1.5"
          strokeDasharray="2 10"
          strokeLinecap="round"
        />
      </g>

      {nodes.map((n) => (
        <line
          key={`spoke-${n.name}`}
          x1={CENTRE}
          y1={CENTRE}
          x2={n.x}
          y2={n.y}
          stroke="#4F46E5"
          strokeOpacity="0.4"
          strokeWidth="1.5"
          strokeDasharray="4 6"
          className="lp-flow"
        />
      ))}

      {/* Core, with a pulse that leaves it. */}
      <circle cx={CENTRE} cy={CENTRE} r={64} fill="#4F46E5" className="lp-pulse" />
      <g className="lp-hub">
        <circle cx={CENTRE} cy={CENTRE} r={74} fill="#4F46E5" fillOpacity="0.14" />
        <circle cx={CENTRE} cy={CENTRE} r={62} fill="url(#map-core)" />
        <text
          x={CENTRE}
          y={CENTRE - 5}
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
          y={CENTRE + 15}
          textAnchor="middle"
          fontSize="15"
          fontWeight="700"
          fill="#FFB866"
          className="font-heading"
        >
          project
        </text>
      </g>

      {nodes.map((n, i) => (
        <g key={n.name} className="lp-node" style={{ animationDelay: `${0.35 + i * 0.12}s` }}>
          <rect
            x={n.x - NODE_W / 2}
            y={n.y - NODE_H / 2}
            width={NODE_W}
            height={NODE_H}
            rx={NODE_H / 2}
            fill="#FFFFFF"
            stroke="#4F46E5"
            strokeOpacity="0.25"
            strokeWidth="1"
          />
          <circle cx={n.x - NODE_W / 2 + 19} cy={n.y} r={12} fill="#4F46E5" />
          <text
            x={n.x - NODE_W / 2 + 19}
            y={n.y + 4.5}
            textAnchor="middle"
            fontSize="12"
            fontWeight="700"
            fill="#FFFFFF"
          >
            {n.number}
          </text>
          <text
            x={n.x - NODE_W / 2 + 40}
            y={n.y + 5}
            fontSize="14"
            fontWeight="600"
            fill="#0F172A"
          >
            {n.name}
          </text>
        </g>
      ))}
    </svg>
  );
}
