import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Outfit, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';

/**
 * UI typeface - everything except the auth screen headings: inputs, buttons,
 * labels, descriptions and links.
 *
 * Exposed as `--font-inter`, which `globals.css` puts on the `body` and
 * Tailwind's `font-sans` resolves to. Both fonts are downloaded and
 * self-hosted by Next at build time and served from `/_next/static/media`,
 * so nothing is requested from Google at runtime.
 */
const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

/**
 * Display typeface - used ONLY on the auth screen headings via the
 * `.font-heading` utility in globals.css. Its modern, geometric, rounded
 * letterforms separate the headings from the UI text underneath them.
 */
const outfit = Outfit({
  subsets: ['latin'],
  variable: '--font-outfit',
  display: 'swap',
});

/**
 * The screens after login (`.app-theme`) use the prototype's typefaces: Plus
 * Jakarta Sans for text and headings, JetBrains Mono for small labels and
 * figures. The sign-up and sign-in screens keep Inter and Outfit.
 */
const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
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
      <body className={`${inter.variable} ${outfit.variable} ${jakarta.variable} ${jetbrainsMono.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
