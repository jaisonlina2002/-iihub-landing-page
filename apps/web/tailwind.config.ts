import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "var(--background)",
        foreground: "var(--foreground)",
        // I2HUB brand colours, taken from the logo.
        brand: {
          navy: "#14367e",
          ink: "#102a63",
          orange: "#ff7a1a",
          rust: "#b9500a", // orange dark enough for small text on white (4.5:1)
          green: "#1e6b3a",
          mist: "#f4f6fb",
        },
      },
      // Inter is the UI typeface; Outfit stays reserved for headings
      // through the `.font-heading` utility in globals.css.
      fontFamily: {
        sans: [
          "var(--font-inter)",
          "ui-sans-serif",
          "system-ui",
          "sans-serif",
        ],
        // Landing page headlines and numerals.
        display: ["var(--font-display)", "Georgia", "serif"],
      },
    },
  },
  plugins: [],
};
export default config;
