import { publicPageMetadata } from '@/shared/utils/site';

export const metadata = publicPageMetadata(
  '/login',
  'Log in',
  'Sign in to I2HUB to share your work, follow innovators and find opportunities.',
);

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return children;
}
