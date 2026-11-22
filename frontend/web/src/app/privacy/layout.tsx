import { publicPageMetadata } from '@/shared/utils/site';

export const metadata = publicPageMetadata(
  '/privacy',
  'Privacy Policy',
  'What I2HUB collects, why, who sees it, how long it is kept and how you stay in control of your data.',
);

export default function PrivacyLayout({ children }: { children: React.ReactNode }) {
  return children;
}
