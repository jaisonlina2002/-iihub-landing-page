import type { Metadata } from 'next';
import { fontVariables } from '@/assets/fonts/fonts';
import PreferencesApplier from '@/shared/layout/PreferencesApplier';
import NavigationTracker from '@/shared/layout/NavigationTracker';
import { INDEXABLE, NOINDEX, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/shared/utils/site';
import './globals.css';

/**
 * Defaults for every page. A page sets its own `title` (shown as
 * "<title> | I2HUB") and description; pages people must sign in to see are
 * marked noindex in their own layout. Non-production builds (development,
 * staging) are noindex everywhere so a test site never shows up in search.
 */
export const metadata: Metadata = {
  metadataBase: SITE_URL ?? undefined,
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: SITE_TITLE,
    type: 'website',
    locale: 'en_IN',
  },
  twitter: { card: 'summary', title: SITE_TITLE, description: SITE_DESCRIPTION },
  robots: INDEXABLE ? undefined : NOINDEX,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${fontVariables} font-sans antialiased`}>
        <PreferencesApplier />
        <NavigationTracker />
        {children}
      </body>
    </html>
  );
}
