import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./features/**/*.{js,ts,jsx,tsx,mdx}",
    "./shared/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      screens: {
        touch: { raw: "(pointer: coarse)" },
      },
      boxShadow: {
        card: "0 1px 2px rgba(30, 27, 75, 0.1), 0 8px 20px -8px rgba(30, 27, 75, 0.18)",
      },
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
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
        brand: {
          navy: "rgb(var(--brand-navy) / <alpha-value>)",
          ink: "rgb(var(--brand-ink) / <alpha-value>)",
          orange: "rgb(var(--brand-orange) / <alpha-value>)",
          rust: "rgb(var(--brand-rust) / <alpha-value>)",
          green: "rgb(var(--brand-green) / <alpha-value>)",
          mist: "rgb(var(--brand-mist) / <alpha-value>)",
        },
      },
      fontFamily: {
        sans: ["var(--font-primary)", "ui-sans-serif", "system-ui", "sans-serif"],
        heading: [
          "var(--font-secondary)",
          "var(--font-primary)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
    },
  },
  plugins: [],
};
export default config;
