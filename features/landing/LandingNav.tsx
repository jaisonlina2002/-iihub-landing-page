'use client';

import { useEffect, useState } from 'react';

import { BASE_PATH } from '@/shared/utils/basePath';

import { NAV_LINKS } from './content';
import LandingThemeToggle from './LandingThemeToggle';
import PreviewButton from './PreviewButton';

const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';

/**
 * The landing page's navigation bar: a floating bar that firms up once you
 * scroll, marks the section you are reading, and folds into a menu on phones.
 */
export default function LandingNav() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string>('');
  const [menuOpen, setMenuOpen] = useState(false);

  // Firm up the bar after the first few pixels of scrolling.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Mark the link of the section that crosses the middle of the screen.
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const sections = NAV_LINKS.map((link) =>
      document.getElementById(link.href.slice(1)),
    ).filter((el): el is HTMLElement => el !== null);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActive(`#${entry.target.id}`);
        }
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  // Escape closes the phone menu.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen]);

  // Prevent the menu from remaining open when resizing to desktop.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const onChange = (event: MediaQueryListEvent) => {
      if (event.matches) setMenuOpen(false);
    };
    if (media.matches) setMenuOpen(false);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  return (
    <header className="sticky top-3 z-40 px-3">
        <div
          className={`mx-auto max-w-6xl rounded-2xl border backdrop-blur-xl transition-all duration-300 motion-reduce:transition-none ${
            scrolled
              ? 'border-slate-200 bg-white/95 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.28)]'
              : 'border-white/70 bg-white/70 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.18)]'
          }`}
        >
        <div className="flex min-h-[3.75rem] items-center justify-between gap-2 py-1.5 pl-3 pr-2 sm:pl-5 sm:pr-2.5">
          <a href={`${BASE_PATH}/`} className={`shrink-0 rounded ${FOCUS}`} aria-label="I2HUB home">
            <img
              src={`${BASE_PATH}/iihub-logo-new.png`}
              alt="I2HUB - Indian Innovators Hub"
              width={1673}
              height={940}
              className="-my-1.5 h-[3.75rem] w-auto object-contain"
            />
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => {
              const isActive = active === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  aria-current={isActive ? 'true' : undefined}
                  className={`relative cursor-pointer whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition-colors duration-200 motion-reduce:transition-none ${FOCUS} ${
                    isActive
                      ? 'bg-indigo-50 text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {link.label}
                </a>
              );
            })}
          </nav>

          <div className="flex min-w-0 items-center gap-1 sm:gap-1.5">
            <PreviewButton
              className={`group inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-full border border-indigo-200 bg-white/80 px-2.5 text-sm font-semibold text-indigo-700 shadow-sm transition-all hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 hover:shadow motion-reduce:transition-none sm:px-4 ${FOCUS}`}
            >
              Log in
              <svg
                viewBox="0 0 24 24"
                className="hidden h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none sm:block"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4" />
                <path d="M10 17l5-5-5-5" />
                <path d="M15 12H3" />
              </svg>
            </PreviewButton>
            <PreviewButton
              className={`inline-flex min-h-[40px] items-center whitespace-nowrap rounded-xl bg-indigo-600 px-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/25 transition-colors duration-200 hover:bg-indigo-700 motion-reduce:transition-none sm:px-4 ${FOCUS}`}
            >
              Sign up
              <span className="hidden sm:inline">&nbsp;free</span>
            </PreviewButton>
            <LandingThemeToggle />

            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="landing-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className={`inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 motion-reduce:transition-none lg:hidden ${FOCUS}`}
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                aria-hidden="true"
              >
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="landing-mobile-menu"
            aria-label="Mobile"
            className="border-t border-slate-100 p-2.5 lg:hidden"
          >
            <ul className="space-y-0.5">
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a
                    href={link.href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex min-h-[48px] items-center rounded-xl px-4 text-base font-medium ${FOCUS} ${
                      active === link.href
                        ? 'bg-indigo-50 text-indigo-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {link.label}
                  </a>
                </li>
              ))}
              <li className="sm:hidden">
                <PreviewButton
                  onClick={() => setMenuOpen(false)}
                  className={`flex min-h-[48px] w-full items-center rounded-xl px-4 text-base font-semibold text-indigo-700 hover:bg-indigo-50 ${FOCUS}`}
                >
                  Log in
                </PreviewButton>
              </li>
            </ul>
          </nav>
        ) : null}
      </div>
    </header>
  );
}
