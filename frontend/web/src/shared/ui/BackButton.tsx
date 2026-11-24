'use client';

import { useRouter, usePathname } from 'next/navigation';
import Glyph from './Glyph';
import { ICON } from './icons';
import { hasInAppHistory, resolveDefaultFallback } from './inAppHistory';

export interface BackButtonProps {
  fallback?: string;
  className?: string;
  label?: string;
}

export default function BackButton({
  fallback,
  className = '',
  label = 'Back',
}: BackButtonProps) {
  const router = useRouter();
  const currentPathname = usePathname();
  const pathname = currentPathname || (typeof window !== 'undefined' ? window.location.pathname : '');
  const fallbackHref = fallback || resolveDefaultFallback(pathname || '');

  function handleClick() {
    if (hasInAppHistory()) {
      router.back();
    } else {
      router.push(fallbackHref);
    }
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="Back"
      className={`inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${className}`}
    >
      <Glyph d={ICON.back} className="h-5 w-5 shrink-0" />
      <span>{label}</span>
    </button>
  );
}
