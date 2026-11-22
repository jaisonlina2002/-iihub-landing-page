import { publicPageMetadata } from '@/shared/utils/site';

export const metadata = publicPageMetadata(
  '/org/login',
  'Organisation sign in',
  'Sign in to manage your organisation or institution page on I2HUB.',
);

export default function OrgLoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
