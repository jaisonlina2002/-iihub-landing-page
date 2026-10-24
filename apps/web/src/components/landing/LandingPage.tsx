import Image from 'next/image';
import Link from 'next/link';

import {
  FOR_ORGANISATIONS,
  JOURNEY,
  NAV_LINKS,
  ONE_UPLOAD,
  PERSONAS,
  PILLARS,
  POST_DOMAINS,
  STAKEHOLDERS,
  THREE_E,
  THREE_E_IN_IIHUB,
  TRUST,
} from './content';
import { Icon } from './icons';

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/* Palette follows the I2HUB prototype: navy (#0F172A) and indigo      */
/* surfaces, saffron (#FF9933) and India green (#128807) accents.      */
/* Only default Tailwind colours + arbitrary hex values are used, so   */
/* no tailwind config change is needed. Headings use `font-heading`    */
/* (Outfit); body text inherits Inter.                                 */
/*                                                                     */
/* Page order follows FRD 3.2 and the prototype's pitch page: promise, */
/* why it exists (one upload), the seven-pillar ecosystem, who gets    */
/* what, how people grow (3E), what you can post, then organisations.  */
/* ------------------------------------------------------------------ */

const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const FOCUS_ON_DARK =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BTN_BASE =
  'inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-all duration-200';
const BTN_PRIMARY = `${BTN_BASE} ${FOCUS} bg-slate-900 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_24px_-12px_rgba(15,23,42,0.7)] hover:bg-slate-800`;
const BTN_OUTLINE = `${BTN_BASE} ${FOCUS} border border-slate-200 bg-white text-slate-900 shadow-sm hover:border-slate-300 hover:bg-slate-50`;

const TRICOLOR = 'bg-gradient-to-r from-[#FF9933] via-white to-[#128807]';
const NAVY_SURFACE = 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900';

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */

function Eyebrow({
  children,
  tone = 'light',
}: {
  children: React.ReactNode;
  tone?: 'light' | 'dark';
}) {
  const colours =
    tone === 'dark'
      ? 'border-[#FF9933]/30 bg-[#FF9933]/10 text-[#FFB866]'
      : 'border-[#FF9933]/30 bg-[#FF9933]/10 text-amber-800';
  return (
    <p
      className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.16em] ${colours}`}
    >
      {children}
    </p>
  );
}

function SectionHeading({
  eyebrow,
  title,
  children,
  tone = 'light',
  centered = false,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  tone?: 'light' | 'dark';
  centered?: boolean;
}) {
  const dark = tone === 'dark';
  return (
    <div className={`max-w-2xl ${centered ? 'mx-auto text-center' : ''}`}>
      <Eyebrow tone={tone}>{eyebrow}</Eyebrow>
      <h2
        className={`font-heading mt-4 text-3xl font-semibold tracking-tight text-balance sm:text-[2.5rem] sm:leading-[1.15] ${
          dark ? 'text-white' : 'text-slate-900'
        }`}
      >
        {title}
      </h2>
      {children ? (
        <p
          className={`mt-4 text-base leading-7 ${
            dark ? 'text-slate-300' : 'text-slate-600'
          }`}
        >
          {children}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className={`h-1 w-full ${TRICOLOR}`} aria-hidden="true" />

      <div className={`${CONTAINER} flex h-16 items-center justify-between gap-4`}>
        <Link href="/" className={`shrink-0 rounded ${FOCUS}`} aria-label="I2HUB home">
          <Image
            src="/iihub-logo.png"
            alt="I2HUB - Indian Innovators Hub"
            width={613}
            height={267}
            priority
            className="h-9 w-auto sm:h-10"
          />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 lg:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`cursor-pointer rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-slate-900 ${FOCUS}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className={`${BTN_BASE} ${FOCUS} px-3 text-slate-700 hover:bg-slate-100 hover:text-slate-900 sm:px-4`}
          >
            <Icon name="login" className="hidden h-4 w-4 sm:block" />
            Log in
          </Link>
          <Link href="/signup" className={`${BTN_PRIMARY} px-4`}>
            Sign up free
            <Icon name="arrow" className="hidden h-4 w-4 sm:block" />
          </Link>
        </div>
      </div>

      {/* Mobile section links: a scrollable row instead of hiding navigation. */}
      <nav
        aria-label="Primary"
        className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 [scrollbar-width:none] lg:hidden [&::-webkit-scrollbar]:hidden"
      >
        {NAV_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className={`shrink-0 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 ${FOCUS}`}
          >
            {link.label}
          </a>
        ))}
      </nav>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

const TAG_STYLES: Record<string, string> = {
  'Research & Projects': 'bg-indigo-50 text-indigo-700 ring-indigo-100',
  'Ready to Patent': 'bg-amber-50 text-amber-800 ring-amber-200',
  'NDA protected': 'bg-rose-50 text-rose-700 ring-rose-100',
};

function HeroBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgb(15 23 42 / 0.045) 1px, transparent 1px), linear-gradient(to bottom, rgb(15 23 42 / 0.045) 1px, transparent 1px)',
          backgroundSize: '44px 44px',
          maskImage:
            'radial-gradient(ellipse 75% 65% at 50% 0%, #000 35%, transparent 100%)',
          WebkitMaskImage:
            'radial-gradient(ellipse 75% 65% at 50% 0%, #000 35%, transparent 100%)',
        }}
      />
      <div className="absolute -right-32 -top-40 h-[30rem] w-[30rem] rounded-full bg-[#FF9933]/15 blur-3xl" />
      <div className="absolute -left-40 top-40 h-[26rem] w-[26rem] rounded-full bg-teal-400/10 blur-3xl" />
    </div>
  );
}

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-slate-50">
      <HeroBackdrop />
      <div
        className={`${CONTAINER} grid items-center gap-16 pb-24 pt-14 sm:pt-20 lg:grid-cols-[1.08fr_0.92fr] lg:pb-28 lg:pt-24`}
      >
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-slate-700 shadow-sm">
            <span className="h-2 w-2 rounded-full bg-[#128807]" aria-hidden="true" />
            India Innovators Hub
          </p>

          <h1 className="font-heading mt-7 text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-slate-900 text-balance sm:text-5xl lg:text-[3.5rem]">
            Where India&rsquo;s next{' '}
            <span className="bg-gradient-to-r from-indigo-600 via-teal-600 to-emerald-600 bg-clip-text text-transparent">
              innovators get discovered.
            </span>
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
            Publish your projects, thesis and startup ideas. Get them verified
            and protected. Then connect with the mentors, institutions, labs,
            employers and funders who can take them further.
          </p>

          <p className="mt-4 max-w-xl text-base font-medium leading-7 text-slate-800">
            Simply put: a professional network, a project registry and a startup
            accelerator, built for India&rsquo;s students.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className={`${BTN_PRIMARY} h-12 px-6 text-base`}>
              Create your account
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <Link href="#ecosystem" className={`${BTN_OUTLINE} h-12 px-6 text-base`}>
              Explore the ecosystem
            </Link>
          </div>

          <p className="mt-5 text-sm text-slate-600">
            Already have an account?{' '}
            <Link
              href="/login"
              className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 transition-colors hover:decoration-indigo-600 ${FOCUS}`}
            >
              Log in
            </Link>
            <span className="mx-2 text-slate-300" aria-hidden="true">
              |
            </span>
            Representing a company or college?{' '}
            <Link
              href="/org/signup"
              className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 transition-colors hover:decoration-indigo-600 ${FOCUS}`}
            >
              Register your organisation
            </Link>
          </p>

          <div className="mt-10 border-t border-slate-200 pt-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
              One account, five personas
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {PERSONAS.map((p) => (
                <li
                  key={p.name}
                  className="rounded-full border border-slate-200 bg-white px-3 py-1 text-sm font-medium text-slate-700"
                >
                  {p.name}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Illustrative example of a post - labelled as such, no fake metrics. */}
        <div className="relative mx-auto w-full max-w-md lg:max-w-none">
          <div
            aria-hidden="true"
            className={`absolute -inset-x-3 -bottom-5 top-6 -z-10 rotate-[2.5deg] overflow-hidden rounded-[28px] ${NAVY_SURFACE} shadow-2xl`}
          >
            <div className={`h-1 w-full ${TRICOLOR}`} />
          </div>

          <article className="relative rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_30px_60px_-30px_rgba(15,23,42,0.45)] sm:p-7">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
                Example post
              </p>
              <span className="flex gap-1" aria-hidden="true">
                <span className="h-1.5 w-1.5 rounded-full bg-[#FF9933]" />
                <span className="h-1.5 w-1.5 rounded-full bg-slate-200" />
                <span className="h-1.5 w-1.5 rounded-full bg-[#128807]" />
              </span>
            </div>
            <h2 className="font-heading mt-4 text-xl font-semibold leading-snug text-slate-900 sm:text-2xl">
              Low-cost soil sensor network for small farms
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              A PG project with a working prototype, looking for a mentor and a
              pilot partner.
            </p>
            <ul className="mt-5 flex flex-wrap gap-2" aria-label="Post details">
              {['Research & Projects', 'Ready to Patent', 'NDA protected'].map(
                (tag) => (
                  <li
                    key={tag}
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${TAG_STYLES[tag]}`}
                  >
                    {tag === 'NDA protected' ? (
                      <Icon name="lock" className="h-3.5 w-3.5" />
                    ) : null}
                    {tag}
                  </li>
                )
              )}
            </ul>
            <div className="mt-6 flex items-center gap-3 border-t border-slate-100 pt-5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-indigo-600 to-teal-600 text-white">
                <Icon name="user" className="h-5 w-5" />
              </span>
              <div className="text-sm">
                <p className="font-semibold text-slate-900">
                  Student &middot; Researcher
                </p>
                <p className="flex items-center gap-1 text-slate-600">
                  <Icon name="check" className="h-4 w-4 text-[#128807]" />
                  Verified institution
                </p>
              </div>
            </div>
          </article>

          {/* Decorative: the three IP states a project can carry. */}
          <div
            aria-hidden="true"
            className="absolute -bottom-9 -left-5 hidden rounded-2xl border border-slate-200 bg-white p-3 shadow-xl sm:block"
          >
            <p className="px-1 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
              IP status
            </p>
            <div className="mt-2 flex gap-1 rounded-xl bg-slate-100 p-1 text-xs font-semibold">
              <span className="rounded-lg px-2.5 py-1 text-slate-500">Open</span>
              <span className="rounded-lg bg-[#FF9933] px-2.5 py-1 text-slate-950 shadow-sm">
                Ready to Patent
              </span>
              <span className="rounded-lg px-2.5 py-1 text-slate-500">Patented</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Why: one upload, then everything connects                           */
/* ------------------------------------------------------------------ */

function Why() {
  return (
    <section id="why" className="scroll-mt-28 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Why this platform exists"
          title="It starts with one upload. Then everything else connects to it."
        >
          Today a student&rsquo;s project sits in one place, the resume in
          another, and opportunities in a dozen more. On IIHub, one verified
          upload is what makes internships, funding, industry challenges and
          shared labs reachable.
        </SectionHeading>

        <ol className="mt-14 grid gap-5 md:grid-cols-3">
          {ONE_UPLOAD.map((step, i) => (
            <li
              key={step.title}
              className="relative rounded-2xl border border-slate-200 bg-slate-50 p-6"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900 text-sm font-bold text-white">
                {i + 1}
              </span>
              <h3 className="font-heading mt-4 text-lg font-semibold text-slate-900">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>

        <p className="font-heading mt-10 text-center text-lg font-semibold text-slate-900 sm:text-xl">
          Your ideas.{' '}
          <span className="text-indigo-700">Verified.</span>{' '}
          <span className="text-teal-700">Connected.</span>{' '}
          <span className="text-amber-700">Rewarded.</span>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem: the seven pillars                                        */
/* ------------------------------------------------------------------ */

const PILLAR_TONES = [
  'bg-indigo-600',
  'bg-violet-600',
  'bg-emerald-600',
  'bg-sky-600',
  'bg-teal-600',
  'bg-amber-500',
  'bg-rose-500',
] as const;

function Ecosystem() {
  return (
    <section id="ecosystem" className="scroll-mt-28 bg-slate-50 py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="One platform, complete innovation ecosystem"
          title="Seven pillars on a single network"
          centered
        >
          Research, innovation, entrepreneurship, mentorship, infrastructure,
          employment and funding all live in one place, so a person can move
          from one to the next without starting over.
        </SectionHeading>

        <div
          className={`relative isolate mt-14 overflow-hidden rounded-3xl ${NAVY_SURFACE} p-8 text-center sm:p-10`}
        >
          <div className={`absolute inset-x-0 top-0 h-1 ${TRICOLOR}`} aria-hidden="true" />
          <p className="font-heading text-2xl font-semibold text-white sm:text-3xl">
            Single Ecosystem Network
          </p>
          <p className="mt-2 text-sm font-semibold uppercase tracking-[0.18em] text-[#FFB866]">
            Connect &middot; Collaborate &middot; Create
          </p>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-slate-300">
            Endless possibilities, from the first project to a funded venture.
          </p>
        </div>

        <ol className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar, i) => (
            <li
              key={pillar.name}
              className="flex flex-col rounded-2xl border border-slate-200 bg-white p-6"
            >
              <span
                className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white ${PILLAR_TONES[i]}`}
              >
                {i + 1}
              </span>
              <h3 className="font-heading mt-4 text-lg font-semibold text-slate-900">
                {pillar.name}
              </h3>
              <ul className="mt-3 space-y-2 border-t border-slate-100 pt-4">
                {pillar.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-slate-700">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#128807]" />
                    {item}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Stakeholder value matrix                                            */
/* ------------------------------------------------------------------ */

function Stakeholders() {
  return (
    <section id="stakeholders" className="scroll-mt-28 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Who it is for"
          title="Everyone in the innovation ecosystem has a reason to be here"
        >
          Eight groups, one network. Each one finds what it is looking for, and
          each one is something the others are looking for.
        </SectionHeading>

        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STAKEHOLDERS.map((s) => (
            <li
              key={s.name}
              className="rounded-2xl border border-slate-200 bg-slate-50 p-6"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200">
                <Icon name={s.icon} />
              </span>
              <h3 className="font-heading mt-4 text-lg font-semibold text-slate-900">
                {s.name}
              </h3>
              <p className="mt-1 text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                Gets
              </p>
              <p className="mt-1 text-sm font-medium leading-6 text-slate-800">
                {s.gets.join(' · ')}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 3E model and the student journey                                    */
/* ------------------------------------------------------------------ */

const E_TONES = [
  { bar: 'bg-sky-500', chip: 'bg-sky-50 text-sky-700 ring-sky-100' },
  { bar: 'bg-violet-500', chip: 'bg-violet-50 text-violet-700 ring-violet-100' },
  { bar: 'bg-[#FF9933]', chip: 'bg-amber-50 text-amber-800 ring-amber-200' },
] as const;

function Growth() {
  return (
    <section
      id="growth"
      className={`relative isolate scroll-mt-28 overflow-hidden ${NAVY_SURFACE} py-20 sm:py-28`}
    >
      <div
        aria-hidden="true"
        className="absolute -right-24 top-1/3 -z-10 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl"
      />
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="How you grow"
          title="People develop by learning, getting exposure and gaining experience"
          tone="dark"
        >
          IIHub is built around the 70:20:10 model: a little formal learning,
          more from other people, and most of it from doing real work.
        </SectionHeading>

        <div
          className="mt-12 flex h-12 overflow-hidden rounded-2xl text-sm font-bold text-slate-950"
          role="img"
          aria-label="Learning mix: 10 percent education, 20 percent exposure, 70 percent experience"
        >
          {THREE_E.map((e, i) => (
            <div
              key={e.name}
              style={{ width: `${e.share}%` }}
              className={`flex items-center justify-center ${E_TONES[i].bar}`}
            >
              <span className="truncate px-1">{e.share}%</span>
            </div>
          ))}
        </div>

        <ul className="mt-6 grid gap-5 md:grid-cols-3">
          {THREE_E.map((e, i) => (
            <li
              key={e.name}
              className="rounded-2xl border border-white/10 bg-white/[0.06] p-6 text-slate-100"
            >
              <div className="flex items-center justify-between">
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${E_TONES[i].chip}`}
                >
                  {e.number}. {e.name}
                </span>
                <span className="font-heading text-2xl font-semibold text-white">
                  {e.share}%
                </span>
              </div>
              <p className="mt-4 text-base font-semibold text-white">{e.line}</p>
              <ul className="mt-3 space-y-2 text-sm text-slate-300">
                {e.items.map((item) => (
                  <li key={item} className="flex items-start gap-2">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#FFB866]" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-white/10 pt-4 text-sm font-medium text-[#FFB866]">
                {e.result}
              </p>
            </li>
          ))}
        </ul>

        <h3 className="font-heading mt-16 text-xl font-semibold text-white">
          How the 3E model shows up on IIHub
        </h3>
        <ul className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {THREE_E_IN_IIHUB.map((item) => (
            <li
              key={item.name}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-5 py-4"
            >
              <p className="text-sm font-semibold text-white">{item.name}</p>
              <p className="mt-0.5 text-sm text-slate-300">{item.note}</p>
            </li>
          ))}
        </ul>

        <h3 className="font-heading mt-16 text-xl font-semibold text-white">
          A student&rsquo;s journey
        </h3>
        <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          {JOURNEY.map((step, i) => (
            <li
              key={step}
              className="flex items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3 text-sm font-medium text-slate-100 lg:flex-col lg:items-start lg:gap-2"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF9933] text-xs font-bold text-slate-950">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Post types                                                          */
/* ------------------------------------------------------------------ */

const DOMAIN_TONES = [
  { bar: 'bg-indigo-500', chip: 'bg-indigo-50 text-indigo-700', check: 'text-indigo-600' },
  { bar: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-700', check: 'text-emerald-600' },
  { bar: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800', check: 'text-amber-600' },
  { bar: 'bg-sky-500', chip: 'bg-sky-50 text-sky-700', check: 'text-sky-600' },
] as const;

function Posts() {
  return (
    <section id="posts" className="scroll-mt-28 bg-slate-50 py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="What you can post"
          title="15 kinds of post, one shared feed"
        >
          Whatever you are working on or looking for, there is a post type for
          it. Every type shows up in the same feed and uses the same search and
          application flow.
        </SectionHeading>

        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POST_DOMAINS.map((domain, i) => {
            const tone = DOMAIN_TONES[i % DOMAIN_TONES.length];
            return (
              <div
                key={domain.title}
                className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
              >
                <div className={`h-1 ${tone.bar}`} aria-hidden="true" />
                <div className="flex flex-1 flex-col p-6">
                  <span
                    className={`self-start rounded-full px-2.5 py-0.5 text-xs font-semibold ${tone.chip}`}
                  >
                    {domain.items.length} types
                  </span>
                  <h3 className="font-heading mt-4 text-lg font-semibold text-slate-900">
                    {domain.title}
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">{domain.blurb}</p>
                  <ul className="mt-5 space-y-2.5 border-t border-slate-100 pt-5">
                    {domain.items.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-2 text-sm font-medium text-slate-800"
                      >
                        <Icon
                          name="check"
                          className={`mt-0.5 h-4 w-4 shrink-0 ${tone.check}`}
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Organisations and institutions                                      */
/* ------------------------------------------------------------------ */

function Organisations() {
  return (
    <section id="organisations" className="scroll-mt-28 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="For organisations and institutions"
          title="Your own page, verified by your own domain"
        >
          Companies and colleges register with a work email. Proving the domain
          is what earns a verified page, so the organisations people see on
          IIHub are the real ones.
        </SectionHeading>

        <div className="mt-14 grid gap-5 md:grid-cols-2">
          {FOR_ORGANISATIONS.map((card) => (
            <div
              key={card.title}
              className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-7"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-900 text-white">
                <Icon name="building" />
              </span>
              <h3 className="font-heading mt-4 text-xl font-semibold text-slate-900">
                {card.title}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{card.who}</p>
              <ul className="mt-5 space-y-2.5 border-t border-slate-200 pt-5">
                {card.points.map((point) => (
                  <li key={point} className="flex items-start gap-2 text-sm text-slate-800">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#128807]" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center">
          <Link href="/org/signup" className={`${BTN_PRIMARY} h-12 px-6 text-base`}>
            Register your organisation
            <Icon name="arrow" className="h-5 w-5" />
          </Link>
          <Link href="/org/login" className={`${BTN_OUTLINE} h-12 px-6 text-base`}>
            Organisation sign in
          </Link>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Trust                                                               */
/* ------------------------------------------------------------------ */

function Trust() {
  return (
    <section className="bg-slate-50 py-20 sm:py-24">
      <div className={`${CONTAINER} grid items-center gap-12 lg:grid-cols-2`}>
        <div>
          <span className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-[#FFB866]">
            <Icon name="shield" />
          </span>
          <SectionHeading
            eyebrow="Trust and security"
            title="Your account and your work stay protected"
          >
            The server decides who you are and what you can do. Nothing
            sensitive depends on what the browser claims.
          </SectionHeading>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {TRUST.map((item) => (
            <li
              key={item}
              className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm font-medium leading-6 text-slate-800"
            >
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#128807] text-white">
                <Icon name="check" className="h-3.5 w-3.5" />
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Final call to action - the sign-up / log-in decision point          */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <div className="grid overflow-hidden rounded-[28px] border border-slate-200 shadow-[0_40px_80px_-40px_rgba(15,23,42,0.35)] lg:grid-cols-[1.1fr_1fr]">
          <div className={`relative isolate overflow-hidden ${NAVY_SURFACE} p-8 sm:p-12`}>
            <div className={`absolute inset-x-0 top-0 h-1 ${TRICOLOR}`} aria-hidden="true" />
            <div
              aria-hidden="true"
              className="absolute -bottom-24 -left-16 -z-10 h-72 w-72 rounded-full bg-[#FF9933]/20 blur-3xl"
            />
            <h2 className="font-heading text-3xl font-semibold leading-tight tracking-tight text-white text-balance sm:text-4xl">
              Upload one project. See who it reaches.
            </h2>
            <p className="mt-4 text-base text-slate-300">
              Create an account in a couple of minutes, build your profile, and
              share your first piece of work.
            </p>
            <p className="mt-10 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              Connect &middot; Collaborate &middot; Create
            </p>
          </div>

          <div className="flex flex-col justify-center gap-4 bg-white p-8 sm:p-12">
            <Link
              href="/signup"
              className={`group flex items-center gap-4 rounded-2xl bg-slate-900 p-5 text-white shadow-lg transition-colors duration-200 hover:bg-slate-800 ${FOCUS}`}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#FF9933] text-slate-950">
                <Icon name="userPlus" />
              </span>
              <span className="flex-1">
                <span className="block text-base font-semibold">
                  Create your account
                </span>
                <span className="block text-sm text-slate-300">New to I2HUB</span>
              </span>
              <Icon
                name="arrow"
                className="h-5 w-5 transition-transform duration-200 group-hover:translate-x-1"
              />
            </Link>

            <Link
              href="/login"
              className={`group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 transition-colors duration-200 hover:border-slate-300 hover:bg-slate-50 ${FOCUS}`}
            >
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Icon name="login" />
              </span>
              <span className="flex-1">
                <span className="block text-base font-semibold">Log in</span>
                <span className="block text-sm text-slate-600">
                  Already have an account
                </span>
              </span>
              <Icon
                name="arrow"
                className="h-5 w-5 text-slate-400 transition-transform duration-200 group-hover:translate-x-1 group-hover:text-slate-700"
              />
            </Link>

            <p className="mt-2 flex items-center gap-2 text-sm text-slate-500">
              <Icon name="lock" className="h-4 w-4 text-[#128807]" />
              {TRUST[0]}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Footer                                                              */
/* ------------------------------------------------------------------ */

function Footer() {
  return (
    <footer className="bg-slate-50">
      <div className={`h-px w-full ${TRICOLOR}`} aria-hidden="true" />
      <div
        className={`${CONTAINER} flex flex-col gap-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <span className="font-heading font-semibold text-slate-900">I2HUB</span>{' '}
          &ndash; India Innovators Hub
        </p>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/terms" className={`rounded font-medium hover:text-slate-900 ${FOCUS}`}>
            Terms
          </Link>
          <Link href="/privacy" className={`rounded font-medium hover:text-slate-900 ${FOCUS}`}>
            Privacy
          </Link>
          <Link href="/org/login" className={`rounded font-medium hover:text-slate-900 ${FOCUS}`}>
            Organisation sign in
          </Link>
          <Link href="/login" className={`rounded font-medium hover:text-slate-900 ${FOCUS}`}>
            Log in
          </Link>
          <Link
            href="/signup"
            className={`rounded font-semibold text-indigo-700 hover:text-indigo-900 ${FOCUS}`}
          >
            Sign up
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <>
      <a
        href="#main"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900 focus:shadow-lg ${FOCUS_ON_DARK}`}
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Why />
        <Ecosystem />
        <Stakeholders />
        <Growth />
        <Posts />
        <Organisations />
        <Trust />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
