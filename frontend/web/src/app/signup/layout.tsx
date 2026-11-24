import { publicPageMetadata } from '@/shared/utils/site';

export const metadata = publicPageMetadata(
  '/signup',
  'Create your account',
  'Join I2HUB free: showcase projects, research and startup ideas, and connect with mentors, colleges and companies.',
);

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return children;
}
