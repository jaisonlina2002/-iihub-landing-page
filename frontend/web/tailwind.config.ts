import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/features/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/shared/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      screens: {
        // Touch screens (phones, most tablets): `touch:min-h-11` gives a control a
        // 44 px tap target there while mouse layouts keep their density.
        touch: { raw: "(pointer: coarse)" },
      },
      boxShadow: {
        // A white card on the tinted page: a tight edge plus a soft lift.
        card: "0 1px 2px rgba(30, 27, 75, 0.1), 0 8px 20px -8px rgba(30, 27, 75, 0.18)",
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        // Semantic UI colours (values and when to use each: globals.css).
        ink: "rgb(var(--ink) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        line: {
          DEFAULT: "rgb(var(--line) / <alpha-value>)",
          strong: "rgb(var(--line-strong) / <alpha-value>)",
          soft: "rgb(var(--line-soft) / <alpha-value>)",
        },
        "surface-muted": "rgb(var(--surface-muted) / <alpha-value>)",
        primary: {
          DEFAULT: "rgb(var(--primary) / <alpha-value>)",
          hover: "rgb(var(--primary-hover) / <alpha-value>)",
          soft: "rgb(var(--primary-soft) / <alpha-value>)",
        },
        danger: {
          DEFAULT: "rgb(var(--danger) / <alpha-value>)",
          soft: "rgb(var(--danger-soft) / <alpha-value>)",
        },
        success: {
          DEFAULT: "rgb(var(--success) / <alpha-value>)",
          soft: "rgb(var(--success-soft) / <alpha-value>)",
        },
        pending: {
          DEFAULT: "rgb(var(--pending) / <alpha-value>)",
          soft: "rgb(var(--pending-soft) / <alpha-value>)",
        },
        // I2HUB brand colours, taken from the logo.
        // Defaults are the original blue brand. Inside `.app-theme` (the screens
        // after login) the same names resolve to the prototype palette instead:
        // see globals.css. The channels are RGB so opacity utilities still work.
        brand: {
          navy: "rgb(var(--brand-navy) / <alpha-value>)",
          ink: "rgb(var(--brand-ink) / <alpha-value>)",
          orange: "rgb(var(--brand-orange) / <alpha-value>)",
          rust: "rgb(var(--brand-rust) / <alpha-value>)",
          green: "rgb(var(--brand-green) / <alpha-value>)",
          mist: "rgb(var(--brand-mist) / <alpha-value>)",
        },
      },
      // Fonts are defined once in src/assets/fonts/fonts.ts. Primary (Inter) is
      // the default; `font-heading` is the secondary (Outfit); `font-mono` is
      // JetBrains Mono. Pages choose by class and never write a font-family.
      fontFamily: {
        sans: ["var(--font-primary)", "ui-sans-serif", "system-ui", "sans-serif"],
        heading: ["var(--font-secondary)", "var(--font-primary)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
