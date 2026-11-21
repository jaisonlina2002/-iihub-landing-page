import { publicPageMetadata } from '@/shared/utils/site';

export const metadata = publicPageMetadata(
  '/org/signup',
  'Register your organisation',
  'Register your company, college or institution on I2HUB with a verified work email.',
);

export default function OrgSignupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
