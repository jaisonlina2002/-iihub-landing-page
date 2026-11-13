import { publicPageMetadata } from '@/lib/site';

export const metadata = publicPageMetadata(
  '/terms',
  'Terms & Conditions',
  'The Indian Innovators Hub (I2HUB) user agreement and terms of use.',
);

export default function TermsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
