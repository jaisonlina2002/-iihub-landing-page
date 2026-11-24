'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import AuthHeading, { ICONS } from '@/features/identity/components/AuthHeading';
import SignupShell from '@/features/identity/components/SignupShell';

/**
 * Shown once, straight after an organisation or institute admin verifies the
 * work-email code. It confirms the verification, lays out what is left as a
 * short checklist, and offers the profile steps now or later.
 *
 * "Skip for now" is a legitimate choice: it goes to the feed with no nagging,
 * and the profile can be finished any time from "Edit page".
 */

type StepState = 'done' | 'next' | 'todo';

const STEPS: { title: string; detail: string; state: StepState }[] = [
  { title: 'Organisation registered', detail: 'Your account is created.', state: 'done' },
  { title: 'Work email verified', detail: 'You proved you control your work domain.', state: 'done' },
  { title: 'About and branding', detail: 'Tagline, about, industry and size.', state: 'next' },
  { title: 'Contact and links', detail: 'City, website, LinkedIn and contact email.', state: 'todo' },
  { title: 'Review your page', detail: 'Preview how others will see it, then publish.', state: 'todo' },
];

const BADGE_CSS = `
@keyframes vb-ring { from { stroke-dashoffset: 176; } to { stroke-dashoffset: 0; } }
@keyframes vb-tick { from { stroke-dashoffset: 40; } to { stroke-dashoffset: 0; } }
@keyframes vb-pop { 0% { transform: scale(0.85); opacity: 0; } 60% { transform: scale(1.06); opacity: 1; } 100% { transform: scale(1); } }
@keyframes vb-pulse { 0% { transform: scale(0.9); opacity: 0.45; } 100% { transform: scale(1.55); opacity: 0; } }
.vb-ring { stroke-dasharray: 176; animation: vb-ring 0.7s ease-out 0.1s both; }
.vb-tick { stroke-dasharray: 40; animation: vb-tick 0.4s ease-out 0.7s both; }
.vb-pop { animation: vb-pop 0.5s ease-out both; }
.vb-pulse { animation: vb-pulse 1.6s ease-out 0.9s 2 both; }
@media (prefers-reduced-motion: reduce) { .vb-ring, .vb-tick, .vb-pop, .vb-pulse { animation: none; } }
`;

/** A check that draws itself inside a ring, once: the moment of being verified. */
function VerifiedBadge() {
  return (
    <div className="relative flex h-full w-full items-center justify-center" aria-hidden="true">
      <style>{BADGE_CSS}</style>
      <span className="vb-pulse absolute inset-0 rounded-full bg-emerald-400/40" />
      <svg viewBox="0 0 64 64" className="vb-pop relative h-[88%] w-[88%]">
        <circle cx="32" cy="32" r="28" fill="#ecfdf5" />
        <circle
          className="vb-ring"
          cx="32"
          cy="32"
          r="28"
          fill="none"
          stroke="#059669"
          strokeWidth="4"
          strokeLinecap="round"
          transform="rotate(-90 32 32)"
        />
        <path
          className="vb-tick"
          d="M20 33l8 8 16-17"
          fill="none"
          stroke="#059669"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function StepMark({ state, index }: { state: StepState; index: number }) {
  if (state === 'done') {
    return (
      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white" aria-hidden="true">
        <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4.5 10.5l3.5 3.5 7.5-8" />
        </svg>
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
        state === 'next'
          ? 'bg-brand-navy text-white ring-4 ring-brand-navy/15'
          : 'bg-slate-100 text-slate-500 ring-1 ring-slate-200'
      }`}
    >
      {index + 1}
    </span>
  );
}

export default function OrgWelcomePage() {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const finished = STEPS.filter((step) => step.state === 'done').length;

  function skip() {
    setLeaving(true);
    router.replace('/feed');
  }

  return (
    <SignupShell>
      <AuthHeading
        icon={ICONS.check}
        visual={<VerifiedBadge />}
        visualSize="sm"
        title="Successfully verified"
        subtitle="Your work email is confirmed and your organisation is ready."
      />

      <div className="space-y-4">
        <div className="rounded-2xl bg-brand-mist p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-heading text-sm font-bold text-brand-navy">Steps to complete your profile</p>
            <p className="text-xs font-semibold text-slate-600">
              {finished} of {STEPS.length} done
            </p>
          </div>
          <div
            className="mt-2 h-1.5 overflow-hidden rounded-full bg-white"
            role="progressbar"
            aria-label="Profile progress"
            aria-valuemin={0}
            aria-valuemax={STEPS.length}
            aria-valuenow={finished}
          >
            <div className="h-full rounded-full bg-brand-navy transition-all" style={{ width: `${(finished / STEPS.length) * 100}%` }} />
          </div>

          <ol className="mt-3 space-y-2.5">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex items-start gap-3" aria-current={step.state === 'next' ? 'step' : undefined}>
                <StepMark state={step.state} index={index} />
                <div className="min-w-0">
                  <p className={`text-sm font-semibold ${step.state === 'todo' ? 'text-slate-600' : 'text-slate-900'}`}>{step.title}</p>
                  <p className="text-xs text-slate-500">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <p className="text-center text-sm text-slate-500">
          It takes about 3 minutes. A complete page appears in search and the Institutes &amp; Labs directory.
        </p>

        <Link
          href="/org/profile-setup"
          className="flex w-full items-center justify-center rounded-xl bg-brand-navy px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-brand-navy/25 transition-all hover:-translate-y-px hover:bg-brand-ink focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 active:translate-y-0 active:scale-[0.99]"
        >
          Complete your profile
        </Link>

        <button
          type="button"
          onClick={skip}
          disabled={leaving}
          className="flex w-full items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition-all hover:bg-slate-50 focus:outline-none focus-visible:ring-4 focus-visible:ring-brand-orange/40 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {leaving ? 'Taking you to the feed…' : 'Skip for now'}
        </button>
      </div>
    </SignupShell>
  );
}
