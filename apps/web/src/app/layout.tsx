import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';

/**
 * The three typefaces are packaged with the app (the @fontsource packages) and
 * loaded from node_modules, so the build and the running site never ask Google
 * for anything. Each is exposed as a CSS variable that `globals.css` and
 * Tailwind use.
 *
 * Inter is the UI text: inputs, buttons, labels, descriptions and links.
 */
const inter = localFont({
  src: '../../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-inter',
  display: 'swap',
});

/** Outfit is the display typeface, used for headings through the `.font-heading` utility. */
const outfit = localFont({
  src: '../../node_modules/@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2',
  weight: '100 900',
  variable: '--font-outfit',
  display: 'swap',
});

/** JetBrains Mono is for the small labels and figures after login. */
const jetbrainsMono = localFont({
  src: [
    { path: '../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2', weight: '400' },
    { path: '../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff2', weight: '500' },
    { path: '../../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff2', weight: '700' },
  ],
  variable: '--font-jetbrains',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'I2HUB - Indian Innovators Hub',
  description:
    'One platform for students, researchers, mentors, companies and universities to share work, find opportunities and collaborate.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${inter.variable} ${outfit.variable} ${jetbrainsMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
