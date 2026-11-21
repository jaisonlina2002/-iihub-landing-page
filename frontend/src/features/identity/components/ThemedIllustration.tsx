'use client';

/**
 * Theme-matched alternative to the Lottie animations.
 *
 * WHY IT EXISTS
 * -------------
 * The stock Lottie files (`profile.json`, `email.json`, `security.json`)
 * carry their own colour palettes, which sit oddly against a page built
 * entirely from slate + indigo. This illustration is drawn from the exact
 * values the rest of the auth screens already use, so it cannot introduce a
 * colour that is not already on the page:
 *
 *   indigo-600  #4F46E5   primary action / verified badge
 *   indigo-100  #E0E7FF   avatar disc
 *   indigo-50   #EEF2FF   card header wash
 *   slate-200   #E2E8F0   rules and secondary bars
 *   slate-100   #F1F5F9   tertiary bars
 *   white       #FFFFFF   card face
 *
 * HOW IT IS BUILT
 * ---------------
 * A hand-drawn SVG animated with CSS keyframes scoped to the two unique
 * class names below - not SMIL, because only CSS animation responds to
 * `prefers-reduced-motion`. The keyframes live in a `<style>` element
 * rendered next to the SVG, and both are disabled by the reduced-motion
 * query at the bottom.
 *
 * The wrapper deliberately mirrors `AuthAnimation` / `LottiePlayer` exactly
 * - same `max-w-xs`, same 250px box - so swapping one for the other cannot
 * move a single pixel of the surrounding layout.
 */

/** Indigo-600: the same value `bg-indigo-600` resolves to. */
const PRIMARY = '#4F46E5';
/** Indigo-100. */
const PRIMARY_SOFT = '#E0E7FF';
/** Indigo-50. */
const PRIMARY_WASH = '#EEF2FF';
/** Slate-200. */
const RULE = '#E2E8F0';
/** Slate-100. */
const BAR = '#F1F5F9';

/** Must match the box `LottiePlayer` renders, so the layout is identical. */
const BOX_HEIGHT = 250;

const KEYFRAMES = `
  @keyframes iihf-shield-bob {
    0%, 100% { transform: translateY(0); }
    50%      { transform: translateY(-6px); }
  }
  @keyframes iihf-halo {
    0%, 100% { opacity: 0; }
    50%      { opacity: 0.12; }
  }
  .iihf-shield-bob { animation: iihf-shield-bob 2.8s ease-in-out infinite; }
  .iihf-halo       { animation: iihf-halo       2.8s ease-in-out infinite; }

  /* Honour the OS setting: show the finished frame, drop the motion. */
  @media (prefers-reduced-motion: reduce) {
    .iihf-shield-bob,
    .iihf-halo { animation: none; }
  }
`;

export default function ThemedIllustration() {
  return (
    <div className="mx-auto w-full max-w-xs">
      <style>{KEYFRAMES}</style>

      <div style={{ height: `${BOX_HEIGHT}px` }}>
        <svg
          viewBox="0 0 320 250"
          width="100%"
          height={BOX_HEIGHT}
          role="presentation"
          aria-hidden="true"
          focusable="false"
          style={{ display: 'block' }}
        >
          {/* ------------------------- the card -------------------------- */}
          <rect
            x="45"
            y="28"
            width="230"
            height="194"
            rx="20"
            fill="#FFFFFF"
            stroke={RULE}
            strokeWidth="1.5"
          />
          <rect
            x="45"
            y="28"
            width="230"
            height="46"
            rx="20"
            fill={PRIMARY_WASH}
          />
          {/* Square off the bottom of the header wash so it reads as a
              band, not a lozenge. */}
          <rect x="45" y="56" width="230" height="18" fill={PRIMARY_WASH} />

          {/* ------------------------- avatar ---------------------------- */}
          <circle cx="95" cy="92" r="28" fill={PRIMARY_SOFT} />
          <circle cx="95" cy="85" r="10" fill={PRIMARY} />
          <path d="M77 112a18 18 0 0 1 36 0z" fill={PRIMARY} />

          {/* ---------------------- identity bars ------------------------ */}
          <rect x="136" y="76" width="104" height="11" rx="5.5" fill={RULE} />
          <rect x="136" y="96" width="70" height="10" rx="5" fill={BAR} />

          {/* ---------------------- content bars ------------------------- */}
          <rect x="72" y="142" width="176" height="9" rx="4.5" fill={BAR} />
          <rect x="72" y="160" width="148" height="9" rx="4.5" fill={BAR} />
          <rect x="72" y="178" width="110" height="9" rx="4.5" fill={BAR} />

          {/* ------------------ verified badge (animates) ---------------- */}
          {/* Soft halo, pulsing behind the shield. */}
          <circle
            className="iihf-halo"
            cx="232"
            cy="176"
            r="34"
            fill={PRIMARY}
          />

          {/* `paint-order: stroke` puts the white ring behind the fill,
              giving a clean separation from the card without a second
              path. */}
          <g className="iihf-shield-bob">
            <path
              d="M232 144l26 10v20c0 18-12 30-26 36-14-6-26-18-26-36v-20z"
              fill={PRIMARY}
              stroke="#FFFFFF"
              strokeWidth="5"
              strokeLinejoin="round"
              paintOrder="stroke"
            />
            <path
              d="M220 175l8 8 17-18"
              fill="none"
              stroke="#FFFFFF"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>
        </svg>
      </div>
    </div>
  );
}
