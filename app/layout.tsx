import type { Metadata } from 'next';

import { fontVariables } from '@/assets/fonts/fonts';
import { NOINDEX, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE } from '@/shared/utils/site';

import './globals.css';

export const metadata: Metadata = {
  title: { default: SITE_TITLE, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  robots: NOINDEX,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    siteName: SITE_TITLE,
    type: 'website',
    locale: 'en_IN',
  },
  twitter: { card: 'summary', title: SITE_TITLE, description: SITE_DESCRIPTION },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${fontVariables} font-sans antialiased`}>{children}</body>
    </html>
  );
}
