import Image from 'next/image';
import Link from 'next/link';

import {
  FEATURES,
  NAV_LINKS,
  ORGANISATIONS,
  PERSONAS,
  POST_DOMAINS,
  STEPS,
  TRUST,
} from './content';
import { Icon } from './icons';

/* ------------------------------------------------------------------ */
/* Design tokens                                                       */
/* Palette follows the IIHUB prototype: navy (#0F172A) and indigo      */
/* surfaces, saffron (#FF9933) and India green (#128807) accents.      */
/* Only default Tailwind colours + arbitrary hex values are used, so   */
/* no tailwind config change is needed. Headings use `font-heading`    */
/* (Outfit); body text inherits Inter.                                 */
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
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <div className="max-w-2xl">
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
        <Link href="/" className={`shrink-0 rounded ${FOCUS}`} aria-label="IIHUB home">
          <Image
            src="/iihub-logo.png"
            alt="IIHUB - Indian Innovators Hub"
            width={613}
            height={267}
            priority
            className="h-9 w-auto sm:h-10"
          />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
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
            Sign up
            <Icon name="arrow" className="hidden h-4 w-4 sm:block" />
          </Link>
        </div>
      </div>

      {/* Mobile section links: a scrollable row instead of hiding navigation. */}
      <nav
        aria-label="Primary"
        className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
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
            Connect &middot; Collaborate &middot; Create
          </p>

          <h1 className="font-heading mt-7 text-[2.5rem] font-semibold leading-[1.08] tracking-tight text-slate-900 text-balance sm:text-5xl lg:text-[3.5rem]">
            One place for{' '}
            <span className="bg-gradient-to-r from-indigo-600 via-teal-600 to-emerald-600 bg-clip-text text-transparent">
              India&rsquo;s innovators
            </span>
            , institutions and opportunities.
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-600">
            IIHUB brings students, researchers, mentors, companies and
            universities onto a single platform. Share your work, find the right
            people and turn ideas into projects, jobs and ventures.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className={`${BTN_PRIMARY} h-12 px-6 text-base`}>
              Create your account
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <Link href="#platform" className={`${BTN_OUTLINE} h-12 px-6 text-base`}>
              See what&rsquo;s inside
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
/* Post-type ticker (decorative; the Posts section lists them for AT) */
/* ------------------------------------------------------------------ */

const MARQUEE_CSS = `
@keyframes iihub-marquee { from { transform: translateX(0); } to { transform: translateX(-50%); } }
.iihub-marquee { animation: iihub-marquee 55s linear infinite; }
.iihub-ticker:hover .iihub-marquee { animation-play-state: paused; }
@media (prefers-reduced-motion: reduce) { .iihub-marquee { animation: none; } }
`;

function PostTypeTicker() {
  const items = POST_DOMAINS.flatMap((d) => d.items);
  const loop = [...items, ...items];
  return (
    <div
      aria-hidden="true"
      className={`iihub-ticker relative overflow-hidden border-y border-[#FF9933]/40 ${NAVY_SURFACE} py-4`}
    >
      <style dangerouslySetInnerHTML={{ __html: MARQUEE_CSS }} />
      <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-16 bg-gradient-to-r from-slate-900 to-transparent" />
      <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-16 bg-gradient-to-l from-slate-900 to-transparent" />
      <ul className="iihub-marquee flex w-max items-center">
        {loop.map((item, i) => (
          <li
            key={`${item}-${i}`}
            className="flex items-center gap-3 whitespace-nowrap px-6 text-sm font-medium text-slate-200"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#FF9933]" />
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Who it is for                                                       */
/* ------------------------------------------------------------------ */

function Who() {
  return (
    <section id="who" className="scroll-mt-28 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Who it is for"
          title="Built for people and for organisations"
        >
          Individuals use one profile for everything they do. Organisations get
          their own profile and dashboard.
        </SectionHeading>

        <div className="mt-14 grid gap-6 lg:grid-cols-2">
          <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-white p-7 sm:p-9">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-indigo-600 to-teal-500" aria-hidden="true" />
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700 ring-1 ring-indigo-100">
              <Icon name="user" />
            </span>
            <h3 className="font-heading mt-5 text-2xl font-semibold text-slate-900">
              Individuals
            </h3>
            <p className="mt-2 text-slate-600">
              One account, five personas. Switch context, not login.
            </p>
            <ul className="mt-7 divide-y divide-slate-100 border-t border-slate-100">
              {PERSONAS.map((p, i) => (
                <li
                  key={p.name}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3.5"
                >
                  <span className="flex items-baseline gap-3">
                    <span className="w-5 text-xs font-semibold tabular-nums text-slate-400">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span className="font-semibold text-slate-900">{p.name}</span>
                  </span>
                  <span className="pl-8 text-sm text-slate-600 sm:pl-0">{p.note}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-slate-50 p-7 sm:p-9">
            <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF9933] to-amber-400" aria-hidden="true" />
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-teal-700 ring-1 ring-slate-200">
              <Icon name="building" />
            </span>
            <h3 className="font-heading mt-5 text-2xl font-semibold text-slate-900">
              Organisations
            </h3>
            <p className="mt-2 text-slate-600">
              Verified profiles with a dashboard to manage people and posts.
            </p>
            <ul className="mt-7 space-y-3">
              {ORGANISATIONS.map((o) => (
                <li
                  key={o.name}
                  className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#128807] text-white">
                    <Icon name="check" className="h-3.5 w-3.5" />
                  </span>
                  <span>
                    <span className="block font-semibold text-slate-900">{o.name}</span>
                    <span className="mt-0.5 block text-sm leading-6 text-slate-600">
                      {o.note}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Posts                                                               */
/* ------------------------------------------------------------------ */

const DOMAIN_TONES = [
  { bar: 'bg-blue-600', chip: 'bg-blue-50 text-blue-700', check: 'text-blue-600' },
  { bar: 'bg-emerald-600', chip: 'bg-emerald-50 text-emerald-700', check: 'text-emerald-600' },
  { bar: 'bg-purple-600', chip: 'bg-purple-50 text-purple-700', check: 'text-purple-600' },
  { bar: 'bg-amber-500', chip: 'bg-amber-50 text-amber-800', check: 'text-amber-600' },
] as const;

function Posts() {
  return (
    <section id="posts" className="scroll-mt-28 bg-slate-50 py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="What you can share"
          title="15 post types, one common format"
        >
          Whatever you are working on, there is a post type for it, and every
          type works with the same feed, search and application flow.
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
/* Platform                                                            */
/* ------------------------------------------------------------------ */

const FEATURE_TONES = [
  'bg-indigo-50 text-indigo-700 ring-indigo-100',
  'bg-blue-50 text-blue-700 ring-blue-100',
  'bg-rose-50 text-rose-700 ring-rose-100',
  'bg-emerald-50 text-emerald-700 ring-emerald-100',
  'bg-teal-50 text-teal-700 ring-teal-100',
  'bg-amber-50 text-amber-700 ring-amber-100',
  'bg-purple-50 text-purple-700 ring-purple-100',
  'bg-sky-50 text-sky-700 ring-sky-100',
] as const;

function Platform() {
  return (
    <section id="platform" className="scroll-mt-28 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Platform"
          title="Everything an innovation ecosystem needs"
        >
          The tools around the posts: protection for your work, structured
          hiring, shared resources and a clear record of who did what.
        </SectionHeading>

        <ul className="mt-14 grid overflow-hidden rounded-3xl border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-4 [&>li]:bg-white gap-px">
          {FEATURES.map((f, i) => (
            <li key={f.title} className="p-7">
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 ${
                  FEATURE_TONES[i % FEATURE_TONES.length]
                }`}
              >
                <Icon name={f.icon} className="h-5 w-5" />
              </span>
              <h3 className="font-heading mt-5 text-base font-semibold text-slate-900">
                {f.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it works                                                        */
/* ------------------------------------------------------------------ */

const STEP_TONES = [
  'bg-emerald-600',
  'bg-blue-600',
  'bg-purple-600',
  'bg-[#FF9933] text-slate-950',
] as const;

function How() {
  return (
    <section id="how" className="scroll-mt-28 bg-slate-50 py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="How it works"
          title="From sign-up to collaboration in four steps"
        />
        <ol className="relative mt-14 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <span
            aria-hidden="true"
            className="absolute left-[12%] right-[12%] top-[2.6rem] hidden border-t-2 border-dashed border-slate-300 lg:block"
          />
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className="relative rounded-2xl border border-slate-200 bg-white p-6"
            >
              <span
                className={`font-heading relative flex h-10 w-10 items-center justify-center rounded-full text-base font-semibold text-white ring-4 ring-slate-50 ${
                  STEP_TONES[i % STEP_TONES.length]
                }`}
              >
                {i + 1}
              </span>
              <p className="mt-5 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-400">
                Step {String(i + 1).padStart(2, '0')}
              </p>
              <h3 className="font-heading mt-1 text-lg font-semibold text-slate-900">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Trust                                                               */
/* ------------------------------------------------------------------ */

function Trust() {
  return (
    <section className={`relative isolate overflow-hidden ${NAVY_SURFACE} py-20 sm:py-28`}>
      <div
        aria-hidden="true"
        className="absolute -right-24 top-1/2 -z-10 h-80 w-80 -translate-y-1/2 rounded-full bg-indigo-500/20 blur-3xl"
      />
      <div className={`${CONTAINER} grid items-center gap-12 lg:grid-cols-2`}>
        <div>
          <span className="mb-6 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-[#FFB866] ring-1 ring-white/15">
            <Icon name="shield" />
          </span>
          <SectionHeading
            eyebrow="Trust and security"
            title="Your account and your work stay protected"
            tone="dark"
          >
            The server decides who you are and what you can do. Nothing sensitive
            depends on what the browser claims.
          </SectionHeading>
        </div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {TRUST.map((item) => (
            <li
              key={item}
              className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-5 text-sm font-medium leading-6 text-slate-100"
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
              Ready to put your work in front of the right people?
            </h2>
            <p className="mt-4 text-base text-slate-300">
              Creating an account takes a couple of minutes.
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
                <span className="block text-sm text-slate-300">New to IIHUB</span>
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
          <span className="font-heading font-semibold text-slate-900">IIHUB</span>{' '}
          &ndash; Indian Innovators Hub
        </p>
        <nav aria-label="Footer" className="flex items-center gap-6">
          <Link
            href="/login"
            className={`rounded font-medium hover:text-slate-900 ${FOCUS}`}
          >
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
        <PostTypeTicker />
        <Who />
        <Posts />
        <Platform />
        <How />
        <Trust />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
