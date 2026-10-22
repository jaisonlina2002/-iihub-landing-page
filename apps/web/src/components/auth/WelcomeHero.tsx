/**
 * The welcome-screen animation: a profile card inside a progress ring that
 * fills to 100%, a check badge that pops in, and confetti and sparkles that
 * drift around it. Pure SVG + CSS keyframes (no library, no network request).
 *
 * People who prefer reduced motion get the finished picture, not a blank:
 * the ring is complete and the badge is visible, nothing moves.
 */
export default function WelcomeHero() {
  return (
    <svg
      viewBox="0 0 200 200"
      className="h-full w-full overflow-visible"
      aria-hidden="true"
      focusable="false"
    >
      <style>{`
        @keyframes wl-ring { from { stroke-dashoffset: 440; } to { stroke-dashoffset: 0; } }
        @keyframes wl-pop { 0% { transform: scale(0); opacity: 0; } 70% { transform: scale(1.25); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes wl-rise { from { transform: translateY(8px); opacity: 0; } to { transform: none; opacity: 1; } }
        @keyframes wl-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-7px); } }
        @keyframes wl-twinkle { 0%, 100% { opacity: 0.25; transform: scale(0.7); } 50% { opacity: 1; transform: scale(1.15); } }
        @keyframes wl-glow { 0%, 100% { opacity: 0.55; } 50% { opacity: 0.95; } }
        .wl-ring { stroke-dasharray: 440; animation: wl-ring 1.6s cubic-bezier(.4,0,.2,1) 0.2s both; }
        .wl-card { animation: wl-rise 0.6s ease-out 0.1s both; }
        .wl-badge { transform-box: fill-box; transform-origin: center; animation: wl-pop 0.55s cubic-bezier(.3,1.4,.5,1) 1.5s both; }
        .wl-glow { animation: wl-glow 3s ease-in-out infinite; }
        .wl-f1 { animation: wl-float 3.2s ease-in-out infinite; }
        .wl-f2 { animation: wl-float 4s ease-in-out -1.2s infinite; }
        .wl-f3 { animation: wl-float 3.6s ease-in-out -2.2s infinite; }
        .wl-s { transform-box: fill-box; transform-origin: center; animation: wl-twinkle 2.4s ease-in-out infinite; }
        .wl-s2 { animation-delay: -0.8s; }
        .wl-s3 { animation-delay: -1.5s; }
        @media (prefers-reduced-motion: reduce) {
          .wl-ring, .wl-card, .wl-badge, .wl-glow, .wl-f1, .wl-f2, .wl-f3, .wl-s { animation: none; }
          .wl-ring { stroke-dashoffset: 0; }
        }
      `}</style>

      {/* soft halo */}
      <circle className="wl-glow" cx="100" cy="100" r="86" fill="#dbe8ff" />
      <circle cx="100" cy="100" r="70" fill="#ffffff" />

      {/* progress ring: track, then the animated fill */}
      <circle cx="100" cy="100" r="70" stroke="#e3ebf8" strokeWidth="8" fill="none" />
      <circle
        className="wl-ring"
        cx="100"
        cy="100"
        r="70"
        stroke="url(#wl-grad)"
        strokeWidth="8"
        strokeLinecap="round"
        fill="none"
        transform="rotate(-90 100 100)"
      />

      {/* profile card */}
      <g className="wl-card">
        <rect x="68" y="72" width="64" height="58" rx="10" fill="#f4f8ff" stroke="#c9dcfb" />
        <circle cx="86" cy="93" r="9" fill="#0b52bd" />
        <circle cx="86" cy="90.5" r="3.2" fill="#fff" />
        <path d="M79.5 99c1.6-3 4-4.2 6.5-4.2s4.9 1.2 6.5 4.2" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        <rect x="100" y="88" width="24" height="5" rx="2.5" fill="#013c88" />
        <rect x="100" y="98" width="17" height="4.5" rx="2.25" fill="#c9dcfb" />
        <rect x="76" y="112" width="48" height="5" rx="2.5" fill="#c9dcfb" />
        <rect x="76" y="112" width="48" height="5" rx="2.5" fill="#ff9933" />
        <rect x="76" y="121" width="30" height="4.5" rx="2.25" fill="#c9dcfb" />
      </g>

      {/* check badge */}
      <g className="wl-badge">
        <circle cx="136" cy="70" r="15" fill="#34c46a" stroke="#fff" strokeWidth="4" />
        <path d="M129.5 70.5l4.4 4.4 8-8.6" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </g>

      {/* confetti */}
      <g className="wl-f1">
        <rect x="30" y="52" width="9" height="9" rx="2" fill="#ff9933" transform="rotate(20 34 56)" />
        <circle cx="172" cy="128" r="4.5" fill="#0b52bd" />
      </g>
      <g className="wl-f2">
        <circle cx="26" cy="124" r="4" fill="#34c46a" />
        <rect x="160" y="40" width="8" height="8" rx="2" fill="#0b52bd" transform="rotate(-18 164 44)" />
      </g>
      <g className="wl-f3">
        <rect x="52" y="168" width="8" height="8" rx="2" fill="#ff9933" transform="rotate(35 56 172)" />
        <circle cx="150" cy="170" r="4" fill="#ff9933" />
      </g>

      {/* sparkles */}
      <path className="wl-s" d="M44 34l2.4 6.2L53 42.6l-6.6 2.4L44 51.2l-2.4-6.2L35 42.6l6.6-2.4z" fill="#ff9933" />
      <path className="wl-s wl-s2" d="M168 84l1.8 4.6L174.4 90.4l-4.6 1.8L168 96.8l-1.8-4.6L161.6 90.4l4.6-1.8z" fill="#0b52bd" />
      <path className="wl-s wl-s3" d="M30 150l1.6 4.2 4.2 1.6-4.2 1.6L30 161.6l-1.6-4.2-4.2-1.6 4.2-1.6z" fill="#34c46a" />

      <defs>
        <linearGradient id="wl-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0b52bd" />
          <stop offset="1" stopColor="#ff9933" />
        </linearGradient>
      </defs>
    </svg>
  );
}
