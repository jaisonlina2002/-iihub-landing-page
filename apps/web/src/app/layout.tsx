import type { Metadata } from 'next';
import { fontVariables } from '@/assets/fonts/fonts';
import PreferencesApplier from '@/components/app/PreferencesApplier';
import './globals.css';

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
      <body className={`${fontVariables} font-sans antialiased`}>
        <PreferencesApplier />
        {children}
      </body>
    </html>
  );
}
