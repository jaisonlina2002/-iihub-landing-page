/**
 * The animated brand panel of the sign-in page.
 *
 * A small living scene instead of a looping clip: a verified-profile card in
 * the middle, three nodes (projects, tokens, Circle connections) orbiting it
 * on a slow ring, dashed "data" lines flowing in from each node, and two
 * floating status pills. Everything is plain SVG moved by CSS keyframes, so
 * there is no animation library to load, it stays sharp at any size, and the
 * whole scene stops for anyone who has asked their system for reduced motion.
 *
 * Decorative only: it carries no information the form does not, so it is
 * hidden from assistive technology.
 */

const SCENE_CSS = `
.ih-hero * { transform-box: fill-box; transform-origin: center; }
.ih-hero .ih-ring { transform-box: view-box; transform-origin: center; animation: ih-spin 70s linear infinite; }
.ih-hero .ih-ring-rev { transform-box: view-box; transform-origin: center; animation: ih-spin 110s linear infinite reverse; }
.ih-hero .ih-drift-a { animation: ih-drift 16s ease-in-out infinite; }
.ih-hero .ih-drift-b { animation: ih-drift 20s ease-in-out -6s infinite reverse; }
.ih-hero .ih-float { animation: ih-float 6s ease-in-out infinite; }
.ih-hero .ih-float-b { animation: ih-float 7.5s ease-in-out -2s infinite; }
.ih-hero .ih-float-c { animation: ih-float 5.5s ease-in-out -4s infinite; }
.ih-hero .ih-float-d { animation: ih-float 8s ease-in-out -1s infinite; }
.ih-hero .ih-flow { stroke-dasharray: 5 9; animation: ih-flow 2.6s linear infinite; }
.ih-hero .ih-flow-b { stroke-dasharray: 5 9; animation: ih-flow 3.2s linear -1s infinite; }
.ih-hero .ih-pulse { animation: ih-pulse 2.8s ease-out infinite; }
.ih-hero .ih-twinkle { animation: ih-twinkle 3.4s ease-in-out infinite; }
.ih-hero .ih-twinkle-b { animation: ih-twinkle 4.2s ease-in-out -1.5s infinite; }
.ih-hero .ih-twinkle-c { animation: ih-twinkle 2.9s ease-in-out -0.8s infinite; }
.ih-hero .ih-grow { transform-origin: left center; animation: ih-grow 4.5s ease-in-out infinite alternate; }
@keyframes ih-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-13px); } }
@keyframes ih-drift { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(22px, -16px) scale(1.1); } }
@keyframes ih-spin { to { transform: rotate(360deg); } }
@keyframes ih-flow { to { stroke-dashoffset: -28; } }
@keyframes ih-pulse { 0% { transform: scale(1); opacity: .55; } 100% { transform: scale(2.4); opacity: 0; } }
@keyframes ih-twinkle { 0%, 100% { opacity: .2; } 50% { opacity: 1; } }
@keyframes ih-grow { from { transform: scaleX(.22); } to { transform: scaleX(1); } }
@media (prefers-reduced-motion: reduce) { .ih-hero * { animation: none !important; } }
`;

export default function LoginHero() {
  return (
    <svg
      className="ih-hero h-full w-full select-none overflow-visible"
      viewBox="0 0 520 520"
      aria-hidden="true"
      focusable="false"
    >
      <style>{SCENE_CSS}</style>
      <defs>
        <radialGradient id="ih-glow-orange" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#FD6801" stopOpacity="0.42" />
          <stop offset="1" stopColor="#FD6801" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="ih-glow-sky" cx="50%" cy="50%" r="50%">
          <stop offset="0" stopColor="#38bdf8" stopOpacity="0.34" />
          <stop offset="1" stopColor="#38bdf8" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="ih-card" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9f0ff" />
        </linearGradient>
        <linearGradient id="ih-bar" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#FD6801" />
          <stop offset="1" stopColor="#ffa24d" />
        </linearGradient>
        <filter id="ih-shadow" x="-30%" y="-30%" width="160%" height="170%">
          <feDropShadow dx="0" dy="14" stdDeviation="14" floodColor="#020c24" floodOpacity="0.4" />
        </filter>
        <filter id="ih-shadow-sm" x="-40%" y="-40%" width="180%" height="190%">
          <feDropShadow dx="0" dy="8" stdDeviation="8" floodColor="#020c24" floodOpacity="0.35" />
        </filter>
      </defs>

      {/* Slow drifting colour glows behind everything. */}
      <circle className="ih-drift-a" cx="400" cy="120" r="150" fill="url(#ih-glow-orange)" />
      <circle className="ih-drift-b" cx="110" cy="410" r="165" fill="url(#ih-glow-sky)" />

      {/* Orbit rings: one turns slowly forwards, one slowly back. */}
      <circle cx="260" cy="260" r="214" fill="none" stroke="#fff" strokeOpacity="0.08" />
      <g className="ih-ring">
        <circle cx="260" cy="260" r="198" fill="none" stroke="#fff" strokeOpacity="0.2" strokeDasharray="3 11" />
        <circle cx="260" cy="62" r="6" fill="#FD6801" />
      </g>
      <g className="ih-ring-rev">
        <circle cx="260" cy="260" r="150" fill="none" stroke="#fff" strokeOpacity="0.14" strokeDasharray="2 9" />
        <circle cx="110" cy="260" r="5" fill="#34c46a" />
      </g>

      {/* Data flowing from each node into the profile card. */}
      <path className="ih-flow" d="M132 168 L214 226" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path className="ih-flow-b" d="M402 188 L310 232" stroke="#FD6801" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path className="ih-flow" d="M388 392 L318 312" stroke="#fff" strokeOpacity="0.55" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path className="ih-flow-b" d="M142 388 L206 312" stroke="#34c46a" strokeOpacity="0.85" strokeWidth="2" strokeLinecap="round" fill="none" />

      {/* Twinkling stars. */}
      <circle className="ih-twinkle" cx="70" cy="110" r="3" fill="#fff" />
      <circle className="ih-twinkle-b" cx="455" cy="288" r="2.5" fill="#fff" />
      <circle className="ih-twinkle-c" cx="226" cy="466" r="3" fill="#fff" />
      <circle className="ih-twinkle" cx="330" cy="38" r="2.5" fill="#fff" />
      <circle className="ih-twinkle-b" cx="38" cy="300" r="2" fill="#fff" />

      {/* ------------------------------------------------ centre: profile card */}
      <g transform="translate(150 196)">
        <g className="ih-float-c" filter="url(#ih-shadow)">
          <rect width="220" height="148" rx="24" fill="url(#ih-card)" />
          {/* avatar */}
          <circle cx="52" cy="50" r="24" fill="#013C88" />
          <circle cx="52" cy="43" r="8.5" fill="#fff" />
          <path d="M36 66c2-9 9-13 16-13s14 4 16 13" fill="#fff" />
          {/* name + role lines */}
          <rect x="90" y="34" width="100" height="11" rx="5.5" fill="#c4d3ee" />
          <rect x="90" y="54" width="68" height="9" rx="4.5" fill="#dde7f8" />
          {/* verification progress */}
          <rect x="24" y="100" width="172" height="11" rx="5.5" fill="#dde7f8" />
          <rect className="ih-grow" x="24" y="100" width="172" height="11" rx="5.5" fill="url(#ih-bar)" />
          <rect x="24" y="122" width="54" height="8" rx="4" fill="#e6edf9" />
          {/* verified badge, with a ring that keeps pulsing out of it */}
          <circle className="ih-pulse" cx="196" cy="30" r="14" fill="#1faa59" />
          <circle cx="196" cy="30" r="14" fill="#1faa59" />
          <path d="M189.5 30.5l4.4 4.4 8-9" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>

      {/* ------------------------------------------------ orbiting nodes */}
      {/* Projects */}
      <g transform="translate(112 148)">
        <g className="ih-float" filter="url(#ih-shadow-sm)">
          <circle r="31" fill="#013C88" stroke="#fff" strokeOpacity="0.25" strokeWidth="2" />
          <path d="M-13 -9h9l4 5h13a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-23a3 3 0 0 1-3-3v-17a3 3 0 0 1 3-3Z" fill="#fff" />
        </g>
      </g>
      {/* Tokens */}
      <g transform="translate(424 170)">
        <g className="ih-float-b" filter="url(#ih-shadow-sm)">
          <circle r="31" fill="#FD6801" stroke="#fff" strokeOpacity="0.4" strokeWidth="2" />
          <circle r="17" fill="none" stroke="#fff" strokeWidth="2.5" />
          <path d="M1.5 -10L-6 2h5l-2 8L7 -3H2Z" fill="#fff" />
        </g>
      </g>
      {/* Circle connections */}
      <g transform="translate(404 408)">
        <g className="ih-float-d" filter="url(#ih-shadow-sm)">
          <circle r="31" fill="#1f9d55" stroke="#fff" strokeOpacity="0.35" strokeWidth="2" />
          <circle cx="-7" cy="-2" r="9" fill="none" stroke="#fff" strokeWidth="2.6" />
          <circle cx="7" cy="-2" r="9" fill="none" stroke="#fff" strokeWidth="2.6" />
        </g>
      </g>
      {/* Trust */}
      <g transform="translate(122 404)">
        <g className="ih-float" filter="url(#ih-shadow-sm)">
          <circle r="25" fill="#ffffff" fillOpacity="0.14" stroke="#fff" strokeOpacity="0.45" strokeWidth="1.5" />
          <path d="M0 -12l11 4v7c0 7-5 12-11 14-6-2-11-7-11-14v-7Z" fill="#fff" />
          <path d="M-5 0l4 4 7-8" fill="none" stroke="#013C88" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>

      {/* ------------------------------------------------ floating status pills */}
      <g transform="translate(262 78)">
        <g className="ih-float-b" filter="url(#ih-shadow-sm)">
          <rect width="132" height="36" rx="18" fill="#fff" />
          <circle cx="19" cy="18" r="8.5" fill="#1faa59" />
          <path d="M14.8 18.2l3 3 5.4-6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="36" y="22.5" fontSize="12.5" fontWeight="700" fill="#0b2a5b" style={{ fontFamily: 'inherit' }}>
            Idea verified
          </text>
        </g>
      </g>
      <g transform="translate(36 330)">
        <g className="ih-float-c" filter="url(#ih-shadow-sm)">
          <rect width="148" height="34" rx="17" fill="#FD6801" />
          <circle cx="18" cy="17" r="8.5" fill="#fff" fillOpacity="0.28" />
          <circle cx="15.6" cy="17" r="3.6" fill="none" stroke="#fff" strokeWidth="1.8" />
          <circle cx="20.4" cy="17" r="3.6" fill="none" stroke="#fff" strokeWidth="1.8" />
          <text x="34" y="21.5" fontSize="12.5" fontWeight="700" fill="#fff" style={{ fontFamily: 'inherit' }}>
            New connection
          </text>
        </g>
      </g>
    </svg>
  );
}

const BACKDROP_CSS = `
.ih-backdrop .ih-orb { position: absolute; border-radius: 9999px; filter: blur(70px); will-change: transform; }
.ih-backdrop .ih-orb-a { width: 620px; height: 620px; right: -190px; top: -170px; background: radial-gradient(closest-side, rgba(253,104,1,.55), rgba(253,104,1,0)); animation: ih-orb 24s ease-in-out infinite; }
.ih-backdrop .ih-orb-b { width: 680px; height: 680px; left: -240px; bottom: -230px; background: radial-gradient(closest-side, rgba(56,189,248,.42), rgba(56,189,248,0)); animation: ih-orb 28s ease-in-out -9s infinite reverse; }
.ih-backdrop .ih-orb-c { width: 520px; height: 520px; left: 18%; top: 34%; background: radial-gradient(closest-side, rgba(99,102,241,.38), rgba(99,102,241,0)); animation: ih-orb 32s ease-in-out -14s infinite; }
@keyframes ih-orb { 0%, 100% { transform: translate(0, 0) scale(1); } 50% { transform: translate(34px, -26px) scale(1.12); } }
@media (prefers-reduced-motion: reduce) { .ih-backdrop .ih-orb { animation: none !important; } }
`;

/**
 * The rich navy background behind the brand panel: a deep gradient, three
 * slowly drifting blurred colour orbs (orange, sky, indigo), a soft diagonal
 * sheen, and a few wide thin rings for depth. No texture, no dots. Decorative
 * only and hidden from assistive technology.
 */
export function LoginBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="ih-backdrop pointer-events-none absolute inset-0 overflow-hidden"
    >
      <style>{BACKDROP_CSS}</style>
      <div className="ih-orb ih-orb-a" />
      <div className="ih-orb ih-orb-b" />
      <div className="ih-orb ih-orb-c" />

      {/* soft diagonal light across the panel */}
      <div className="absolute inset-0 bg-[linear-gradient(118deg,rgba(255,255,255,0)_30%,rgba(255,255,255,0.07)_46%,rgba(255,255,255,0)_62%)]" />

      {/* wide thin rings, bottom-right, for depth */}
      <svg
        className="absolute -bottom-40 -right-40 h-[720px] w-[720px]"
        viewBox="0 0 720 720"
        fill="none"
        focusable="false"
      >
        <circle cx="360" cy="360" r="340" stroke="#fff" strokeOpacity="0.07" strokeWidth="1.5" />
        <circle cx="360" cy="360" r="270" stroke="#fff" strokeOpacity="0.08" strokeWidth="1.5" />
        <circle cx="360" cy="360" r="200" stroke="#fff" strokeOpacity="0.09" strokeWidth="1.5" />
      </svg>

      {/* gentle vignette so the edges settle */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0)_55%,rgba(2,10,36,0.45)_100%)]" />
    </div>
  );
}
