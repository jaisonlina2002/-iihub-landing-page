'use client';

import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { LogIn, Menu, UserPlus, X } from 'lucide-react';

import { BASE_PATH } from '@/shared/utils/basePath';

import { NAV_LINKS } from './content';
import GlassButton from './GlassButton';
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
  const navInnerRef = useRef<HTMLDivElement>(null);
  const scrollFrameRef = useRef<number | null>(null);

  // Firm up the bar after the first few pixels of scrolling.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Keep the active link in sync with the section under the sticky bar.
  useEffect(() => {
    const sections = NAV_LINKS.flatMap((link) => {
      const element = document.getElementById(link.href.slice(1));
      return element ? [{ href: link.href, element }] : [];
    });

    if (sections.length === 0) return;

    const getOffset = () =>
      (navInnerRef.current?.getBoundingClientRect().height ?? 0) + 28;

    const updateActive = () => {
      const activationOffset = getOffset() + 2;
      const scrollY = window.scrollY;
      let next = sections[0]?.href ?? '';

      if (scrollY > 4) {
        for (const section of sections) {
          if (section.element.getBoundingClientRect().top <= activationOffset) {
            next = section.href;
          }
        }

        const pageBottom = window.innerHeight + scrollY;
        if (pageBottom >= document.documentElement.scrollHeight - 4) {
          next = sections[sections.length - 1]?.href ?? next;
        }
      }

      setActive((current) => (current === next ? current : next));
    };

    const scheduleUpdate = () => {
      if (scrollFrameRef.current !== null) return;
      scrollFrameRef.current = window.requestAnimationFrame(() => {
        scrollFrameRef.current = null;
        updateActive();
      });
    };

    updateActive();
    window.addEventListener('scroll', scheduleUpdate, { passive: true });
    window.addEventListener('resize', scheduleUpdate);
    window.addEventListener('hashchange', scheduleUpdate);

    return () => {
      window.removeEventListener('scroll', scheduleUpdate);
      window.removeEventListener('resize', scheduleUpdate);
      window.removeEventListener('hashchange', scheduleUpdate);
      if (scrollFrameRef.current !== null) {
        window.cancelAnimationFrame(scrollFrameRef.current);
        scrollFrameRef.current = null;
      }
    };
  }, []);

  function handleNavClick(
    event: ReactMouseEvent<HTMLAnchorElement>,
    href: string,
  ) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    const target = document.getElementById(href.slice(1));
    if (!target) return;

    event.preventDefault();
    setMenuOpen(false);
    setActive(href);

    window.setTimeout(() => {
      const offset = (navInnerRef.current?.getBoundingClientRect().height ?? 0) + 28;
      const top = href === '#home'
        ? 0
        : Math.max(0, window.scrollY + target.getBoundingClientRect().top - offset);
      const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
      window.history.pushState(null, '', href);
    }, 0);
  }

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
    <header className="ihub-nav-header sticky top-3 z-40 px-3">
        <div
          className={`mx-auto max-w-6xl rounded-2xl border backdrop-blur-xl transition-all duration-300 motion-reduce:transition-none ${
            scrolled
              ? 'border-slate-200 bg-white/95 shadow-[0_12px_32px_-12px_rgba(15,23,42,0.28)]'
              : 'border-white/70 bg-white/70 shadow-[0_6px_20px_-12px_rgba(15,23,42,0.18)]'
          }`}
        >
        <div
          ref={navInnerRef}
          className="ihub-nav-inner flex min-h-[3.75rem] items-center justify-between gap-2 py-1.5 pl-3 pr-2 sm:pl-5 sm:pr-2.5"
        >
          <a href={`${BASE_PATH}/`} className={`ihub-nav-logo shrink-0 rounded ${FOCUS}`} aria-label="I2HUB home">
            <img
              src={`${BASE_PATH}/iihub-logo-new.png`}
              alt="I2HUB - Indian Innovators Hub"
              width={1673}
              height={940}
              className="-my-1.5 h-[3.75rem] w-auto object-contain"
            />
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-0.5 lg:flex">
            {NAV_LINKS.map((link) => {
              const isActive = active === link.href;
              return (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={(event) => handleNavClick(event, link.href)}
                  aria-current={isActive ? 'true' : undefined}
                  className={`relative cursor-pointer whitespace-nowrap rounded-xl px-1 py-2 text-xs font-medium transition-colors duration-200 motion-reduce:transition-none xl:px-2 xl:text-sm ${FOCUS} ${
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

          <div className="ihub-nav-actions flex min-w-0 items-center gap-1 sm:gap-[5px]">
            <GlassButton
              className={`ihub-glass-nav ihub-nav-login min-h-9 text-[13px] font-semibold ${FOCUS}`}
              icon={<LogIn />}
            >
              Log in
            </GlassButton>
            <GlassButton
              className={`ihub-glass-nav ihub-nav-signup min-h-9 text-[13px] font-semibold ${FOCUS}`}
              icon={<UserPlus />}
            >
              Sign up
              <span className="hidden sm:inline">&nbsp;free</span>
            </GlassButton>
            <LandingThemeToggle />

            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="landing-mobile-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className={`ihub-nav-menu inline-flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 motion-reduce:transition-none lg:hidden ${FOCUS}`}
            >
              {menuOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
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
                    onClick={(event) => handleNavClick(event, link.href)}
                    aria-current={active === link.href ? 'true' : undefined}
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
