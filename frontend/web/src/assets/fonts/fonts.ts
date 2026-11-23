import localFont from 'next/font/local';

/**
 * The only place fonts are defined. The font files sit next to this file, so
 * nothing is fetched from Google at build or run time, and nothing depends on
 * node_modules.
 *
 * Two families, each with one job:
 *
 *   primary    Inter          body text, buttons, inputs, labels, everything by default
 *   secondary  Outfit         headings and big numbers (Tailwind class `font-heading`)
 *   mono       JetBrains Mono small labels and figures    (Tailwind class `font-mono`)
 *
 * Each sets one CSS variable (`--font-primary`, `--font-secondary`, `--font-mono`).
 * `tailwind.config.ts` and `globals.css` read those variables, so a page picks a
 * font only by class name (`font-sans` is the default, `font-heading`,
 * `font-mono`) and never writes a `font-family` of its own.
 */

export const primary = localFont({
  src: './Inter-Variable.woff2',
  weight: '100 900',
  variable: '--font-primary',
  display: 'swap',
});

export const secondary = localFont({
  src: './Outfit-Variable.woff2',
  weight: '100 900',
  variable: '--font-secondary',
  display: 'swap',
});

export const mono = localFont({
  src: [
    { path: './JetBrainsMono-400.woff2', weight: '400' },
    { path: './JetBrainsMono-500.woff2', weight: '500' },
    { path: './JetBrainsMono-700.woff2', weight: '700' },
  ],
  variable: '--font-mono',
  display: 'swap',
});

/** The three variable classes to put on <body> so every page can use the fonts. */
export const fontVariables = `${primary.variable} ${secondary.variable} ${mono.variable}`;
