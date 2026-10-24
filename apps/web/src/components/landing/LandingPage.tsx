import Image from 'next/image';
import Link from 'next/link';

import AudienceTabs from './AudienceTabs';
import EcosystemMap from './EcosystemMap';
import {
  FACTS,
  FOR_ORGANISATIONS,
  JOURNEY,
  NAV_LINKS,
  ONE_UPLOAD,
  PILLARS,
  POST_DOMAINS,
  STAKEHOLDERS,
  THREE_E,
  THREE_E_IN_IIHUB,
  TRUST,
} from './content';
import { Icon } from './icons';

/* ------------------------------------------------------------------ */
/* Design                                                              */
/*                                                                     */
/* Warm paper (#FAF7F2) and deep ink (#0B1020) carry the page; the     */
/* brand's saffron (#FF9933), India green (#128807) and indigo are     */
/* the accents. Headings use `font-heading` (Outfit), body text Inter. */
/* Only default Tailwind colours and arbitrary values, so there is no  */
/* config change.                                                      */
/*                                                                     */
/* Order follows FRD 3.2 and the prototype's pitch page: the promise   */
/* and the ecosystem diagram, who it is for, how it starts (one        */
/* upload), the seven pillars, how people grow (3E), what you can      */
/* post, then organisations.                                           */
/* ------------------------------------------------------------------ */

const INK = 'text-[#0B1020]';
const PAPER = 'bg-[#FAF7F2]';
const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const FOCUS_ON_DARK =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BTN_BASE =
  'inline-flex whitespace-nowrap min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl px-5 text-sm font-semibold transition-colors duration-200';
const BTN_PRIMARY = `${BTN_BASE} ${FOCUS} bg-[#0B1020] text-white shadow-[0_12px_24px_-12px_rgba(11,16,32,0.7)] hover:bg-slate-800`;
const BTN_OUTLINE = `${BTN_BASE} ${FOCUS} border border-slate-300 bg-white text-[#0B1020] hover:border-slate-400 hover:bg-slate-50`;
const BTN_SAFFRON = `${BTN_BASE} ${FOCUS_ON_DARK} bg-[#FF9933] text-[#0B1020] hover:bg-[#ffa94d]`;
const BTN_GHOST_DARK = `${BTN_BASE} ${FOCUS_ON_DARK} border border-white/25 text-white hover:bg-white/10`;

const TRICOLOR = 'bg-gradient-to-r from-[#FF9933] via-white to-[#128807]';

const MOTION_CSS = `
@keyframes iihub-orbit { to { transform: rotate(360deg); } }
.iihub-orbit { transform-box: fill-box; transform-origin: center; animation: iihub-orbit 70s linear infinite; }
@media (prefers-reduced-motion: reduce) { .iihub-orbit { animation: none; } }
`;

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */

function Eyebrow({ children, dark = false }: { children: React.ReactNode; dark?: boolean }) {
  return (
    <p
      className={`inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.18em] ${
        dark ? 'text-[#FFB866]' : 'text-[#B45309]'
      }`}
    >
      <span className="h-px w-6 bg-current" aria-hidden="true" />
      {children}
    </p>
  );
}

function SectionHeading({
  eyebrow,
  title,
  children,
  dark = false,
  centered = false,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
  dark?: boolean;
  centered?: boolean;
}) {
  return (
    <div className={`max-w-2xl ${centered ? 'mx-auto text-center' : ''}`}>
      <Eyebrow dark={dark}>{eyebrow}</Eyebrow>
      <h2
        className={`font-heading mt-4 text-3xl font-semibold leading-[1.1] tracking-tight text-balance sm:text-5xl ${
          dark ? 'text-white' : INK
        }`}
      >
        {title}
      </h2>
      {children ? (
        <p className={`mt-5 text-base leading-7 sm:text-lg sm:leading-8 ${dark ? 'text-slate-300' : 'text-slate-600'}`}>
          {children}
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header: a floating bar, so content never hides behind it            */
/* ------------------------------------------------------------------ */

function Header() {
  return (
    <header className="sticky top-3 z-30 px-3">
      <div className="mx-auto max-w-6xl rounded-2xl border border-slate-200/80 bg-white/90 shadow-[0_10px_30px_-18px_rgba(11,16,32,0.35)] backdrop-blur-md">
        <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-5">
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

          <nav aria-label="Primary" className="hidden items-center gap-0.5 xl:flex">
            {NAV_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors duration-200 hover:bg-slate-100 hover:text-[#0B1020] ${FOCUS}`}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className={`${BTN_BASE} ${FOCUS} px-3 text-slate-700 hover:bg-slate-100 sm:px-4`}
            >
              Log in
            </Link>
            <Link href="/signup" className={`${BTN_PRIMARY} px-4`}>
              Sign up free
            </Link>
          </div>
        </div>

        <nav
          aria-label="Primary"
          className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-2 [scrollbar-width:none] xl:hidden [&::-webkit-scrollbar]:hidden"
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
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className={`relative isolate overflow-hidden ${PAPER} pt-14 sm:pt-20`}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute -right-40 top-10 h-[34rem] w-[34rem] rounded-full bg-[#FF9933]/15 blur-3xl" />
        <div className="absolute -left-48 bottom-0 h-[28rem] w-[28rem] rounded-full bg-[#128807]/10 blur-3xl" />
      </div>

      <div className={`${CONTAINER} grid items-center gap-12 pb-16 lg:grid-cols-[1fr_0.95fr] lg:gap-8 lg:pb-24`}>
        <div>
          <Eyebrow>India Innovators Hub</Eyebrow>

          <h1 className={`font-heading mt-6 text-[2.75rem] font-semibold leading-[1.04] tracking-tight text-balance sm:text-6xl lg:text-[4.25rem] ${INK}`}>
            Where India&rsquo;s next innovators{' '}
            <span className="relative whitespace-nowrap">
              <span className="relative z-10">get discovered.</span>
              <span
                aria-hidden="true"
                className="absolute inset-x-0 bottom-1 z-0 h-3 rounded-sm bg-[#FF9933]/45 sm:bottom-2 sm:h-4"
              />
            </span>
          </h1>

          <p className="mt-7 max-w-xl text-lg leading-8 text-slate-700">
            Publish your projects, thesis and startup ideas. Get them verified
            and protected. Then connect with the mentors, institutions, labs,
            employers and funders who can take them further.
          </p>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/signup" className={`${BTN_PRIMARY} h-12 px-7 text-base`}>
              Create your account
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <Link href="#who" className={`${BTN_OUTLINE} h-12 px-7 text-base`}>
              See what it does for you
            </Link>
          </div>

          <p className="mt-5 text-sm text-slate-600">
            Already have an account?{' '}
            <Link
              href="/login"
              className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 hover:decoration-indigo-600 ${FOCUS}`}
            >
              Log in
            </Link>
            <span className="mx-2 text-slate-300" aria-hidden="true">
              |
            </span>
            Company or college?{' '}
            <Link
              href="/org/signup"
              className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 hover:decoration-indigo-600 ${FOCUS}`}
            >
              Register your organisation
            </Link>
          </p>
        </div>

        {/* FR-2.1: the ecosystem diagram. A plain pillar list takes over below lg (FR-2.4). */}
        <div className="relative mx-auto w-full max-w-xl">
          <div className="hidden lg:block">
            <EcosystemMap />
          </div>
          <div className="lg:hidden">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
              One network, seven pillars
            </p>
            <ol className="mt-3 flex flex-wrap gap-2">
              {PILLARS.map((p, i) => (
                <li
                  key={p.name}
                  className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-[#0B1020]"
                >
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0B1020] text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                  {p.name}
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>

      {/* Facts about the product, not usage numbers. */}
      <div className="border-y border-slate-200 bg-white">
        <dl className={`${CONTAINER} grid grid-cols-2 gap-y-6 py-8 lg:grid-cols-4`}>
          {FACTS.map((fact) => (
            <div key={fact.label} className="lg:border-l lg:border-slate-200 lg:pl-6 lg:first:border-l-0 lg:first:pl-0">
              <dd className={`font-heading text-4xl font-semibold ${INK}`}>{fact.value}</dd>
              <dt className="mt-1 text-sm text-slate-600">{fact.label}</dt>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Who it is for                                                       */
/* ------------------------------------------------------------------ */

function Who() {
  return (
    <section id="who" className="scroll-mt-24 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading eyebrow="Who it is for" title="Pick who you are. See what you get.">
          IIHub brings the four groups of the innovation ecosystem into one
          place, so each can find the others.
        </SectionHeading>

        <div className="mt-12">
          <AudienceTabs />
        </div>

        {/* FR-2.3: the stakeholder value matrix. */}
        <div className="mt-14">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
            Stakeholder value matrix
          </p>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STAKEHOLDERS.map((s) => (
              <li
                key={s.name}
                className={`flex items-start gap-3 rounded-2xl border border-slate-200 ${PAPER} p-4`}
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-indigo-700 ring-1 ring-slate-200">
                  <Icon name={s.icon} className="h-5 w-5" />
                </span>
                <div>
                  <p className={`text-sm font-semibold ${INK}`}>{s.name}</p>
                  <p className="mt-0.5 text-sm leading-5 text-slate-600">{s.gets.join(' · ')}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* How it starts: one upload                                           */
/* ------------------------------------------------------------------ */

function Why() {
  return (
    <section id="why" className="relative isolate scroll-mt-24 overflow-hidden bg-[#0B1020] py-20 sm:py-28">
      <div aria-hidden="true" className="absolute -left-24 top-0 -z-10 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl" />
      <div aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${TRICOLOR}`} />
      <div className={CONTAINER}>
        <SectionHeading
          dark
          eyebrow="How it starts"
          title="One upload. Then everything else connects to it."
        >
          Today a student&rsquo;s project sits in one place, the resume in
          another, and opportunities in a dozen more. On IIHub, one verified
          upload is what makes internships, funding, industry challenges and
          shared labs reachable.
        </SectionHeading>

        <ol className="mt-14 grid gap-px overflow-hidden rounded-3xl bg-white/10 md:grid-cols-3">
          {ONE_UPLOAD.map((step, i) => (
            <li key={step.title} className="bg-[#0B1020] p-8">
              <span className="font-heading text-5xl font-semibold text-[#FF9933]">0{i + 1}</span>
              <h3 className="font-heading mt-5 text-xl font-semibold text-white">{step.title}</h3>
              <p className="mt-3 text-sm leading-6 text-slate-300">{step.body}</p>
            </li>
          ))}
        </ol>

        <p className="font-heading mt-12 text-center text-xl font-semibold text-white sm:text-2xl">
          Your ideas. <span className="text-[#FFB866]">Verified.</span>{' '}
          <span className="text-[#7DD3C0]">Connected.</span>{' '}
          <span className="text-[#C4B5FD]">Rewarded.</span>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem: the seven pillars, in detail                             */
/* ------------------------------------------------------------------ */

const PILLAR_ACCENTS = [
  'bg-indigo-600',
  'bg-violet-600',
  'bg-emerald-600',
  'bg-sky-600',
  'bg-teal-600',
  'bg-amber-600',
  'bg-rose-600',
] as const;

function Ecosystem() {
  return (
    <section id="ecosystem" className={`scroll-mt-24 ${PAPER} py-20 sm:py-28`}>
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="One platform. Complete innovation ecosystem."
          title="Seven pillars on a single network"
        >
          Connect, collaborate, create. A person can move from research to a
          funded venture without starting over, because every pillar is on the
          same network.
        </SectionHeading>

        <ol className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar, i) => (
            <li
              key={pillar.name}
              className={`flex flex-col rounded-3xl border border-slate-200 bg-white p-6 ${
                i === 0 ? 'lg:col-span-2' : ''
              }`}
            >
              <div className="flex items-center gap-3">
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-bold text-white ${PILLAR_ACCENTS[i]}`}>
                  {i + 1}
                </span>
                <h3 className={`font-heading text-xl font-semibold ${INK}`}>{pillar.name}</h3>
              </div>
              <ul className="mt-5 space-y-2 border-t border-slate-100 pt-4">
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
/* How you grow: the 3E model                                          */
/* ------------------------------------------------------------------ */

const E_BARS = ['bg-sky-500', 'bg-violet-500', 'bg-[#FF9933]'] as const;

function Growth() {
  return (
    <section id="growth" className="scroll-mt-24 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="How you grow"
          title="Learn. Get exposure. Gain experience."
        >
          IIHub follows the 70:20:10 model: a little formal learning, more from
          other people, and most of it from doing real work. The platform is
          built to give you all three.
        </SectionHeading>

        <div
          className="mt-12 flex h-14 overflow-hidden rounded-2xl text-base font-bold text-[#0B1020]"
          role="img"
          aria-label="Learning mix: 10 percent education, 20 percent exposure, 70 percent experience"
        >
          {THREE_E.map((e, i) => (
            <div
              key={e.name}
              style={{ width: `${e.share}%` }}
              className={`flex items-center justify-center ${E_BARS[i]}`}
            >
              {e.share}%
            </div>
          ))}
        </div>

        <ul className="mt-6 grid gap-4 md:grid-cols-3">
          {THREE_E.map((e) => (
            <li key={e.name} className={`rounded-3xl border border-slate-200 ${PAPER} p-6`}>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">
                {e.number}. {e.name}
              </p>
              <p className={`font-heading mt-2 text-2xl font-semibold ${INK}`}>{e.line}</p>
              <ul className="mt-4 space-y-2">
                {e.items.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-sm text-slate-700">
                    <Icon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#128807]" />
                    {item}
                  </li>
                ))}
              </ul>
              <p className="mt-4 border-t border-slate-200 pt-4 text-sm font-semibold text-[#B45309]">
                {e.result}
              </p>
            </li>
          ))}
        </ul>

        <div className="mt-16 grid gap-10 lg:grid-cols-2">
          <div>
            <h3 className={`font-heading text-xl font-semibold ${INK}`}>
              How the 3E model shows up on IIHub
            </h3>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {THREE_E_IN_IIHUB.map((item) => (
                <li key={item.name} className="rounded-2xl border border-slate-200 px-4 py-3">
                  <p className={`text-sm font-semibold ${INK}`}>{item.name}</p>
                  <p className="mt-0.5 text-sm text-slate-600">{item.note}</p>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className={`font-heading text-xl font-semibold ${INK}`}>A student&rsquo;s journey</h3>
            <ol className="mt-5 space-y-0">
              {JOURNEY.map((step, i) => (
                <li key={step} className="relative flex items-center gap-4 pb-5 last:pb-0">
                  {i < JOURNEY.length - 1 ? (
                    <span aria-hidden="true" className="absolute left-[15px] top-8 h-[calc(100%-1rem)] w-px bg-slate-200" />
                  ) : null}
                  <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0B1020] text-xs font-bold text-white">
                    {i + 1}
                  </span>
                  <span className={`text-sm font-semibold ${INK}`}>{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Post types                                                          */
/* ------------------------------------------------------------------ */

const DOMAIN_ACCENTS = [
  { dot: 'bg-indigo-500', chip: 'bg-indigo-50 text-indigo-800 ring-indigo-200' },
  { dot: 'bg-emerald-500', chip: 'bg-emerald-50 text-emerald-800 ring-emerald-200' },
  { dot: 'bg-amber-500', chip: 'bg-amber-50 text-amber-900 ring-amber-200' },
  { dot: 'bg-sky-500', chip: 'bg-sky-50 text-sky-800 ring-sky-200' },
] as const;

function Posts() {
  return (
    <section id="posts" className={`scroll-mt-24 ${PAPER} py-20 sm:py-28`}>
      <div className={CONTAINER}>
        <SectionHeading eyebrow="Post types" title="15 kinds of post, one shared feed">
          Whatever you are working on or looking for, there is a post type for
          it. Every type shows up in the same feed and uses the same search and
          application flow.
        </SectionHeading>

        <div className="mt-14 grid gap-x-10 gap-y-10 md:grid-cols-2">
          {POST_DOMAINS.map((domain, i) => {
            const accent = DOMAIN_ACCENTS[i % DOMAIN_ACCENTS.length];
            return (
              <div key={domain.title}>
                <div className="flex items-center gap-3">
                  <span className={`h-3 w-3 rounded-full ${accent.dot}`} aria-hidden="true" />
                  <h3 className={`font-heading text-xl font-semibold ${INK}`}>{domain.title}</h3>
                </div>
                <p className="mt-1 text-sm text-slate-600">{domain.blurb}</p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {domain.items.map((item) => (
                    <li
                      key={item}
                      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold ring-1 ${accent.chip}`}
                    >
                      {item}
                    </li>
                  ))}
                </ul>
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

/** A labelled example of the page an organisation gets. No real data. */
function OrgPagePreview() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-label="Example organisation page" role="group">
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_40px_70px_-40px_rgba(11,16,32,0.5)]">
        <div className="h-24 bg-gradient-to-r from-indigo-700 via-indigo-600 to-sky-500" aria-hidden="true" />
        <div className="px-6 pb-5">
          <span
            aria-hidden="true"
            className="-mt-9 flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-xl border-4 border-white bg-[#0B1020] text-2xl font-black text-white shadow-md"
          >
            AL
          </span>
          <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500">
            Example page
          </p>
          <p className={`font-heading text-xl font-semibold ${INK}`}>Acme Labs</p>
          <p className="text-sm text-slate-600">Tools for builders</p>
          <p className="mt-0.5 text-sm text-slate-500">Startup &middot; Software &middot; Bengaluru</p>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
            <Icon name="check" className="h-3.5 w-3.5" />
            Domain verified
          </span>
          <div className="mt-4 flex gap-5 border-t border-slate-200 text-sm font-semibold" aria-hidden="true">
            <span className="border-b-2 border-indigo-600 py-2.5 text-indigo-700">Home</span>
            <span className="py-2.5 text-slate-500">About</span>
            <span className="py-2.5 text-slate-500">Dashboard</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Organisations() {
  return (
    <section id="organisations" className="scroll-mt-24 bg-white py-20 sm:py-28">
      <div className={`${CONTAINER} grid items-center gap-14 lg:grid-cols-[1fr_0.9fr]`}>
        <div>
          <SectionHeading
            eyebrow="For organisations and institutions"
            title="Your own page, verified by your own domain."
          >
            Companies and colleges register with a work email. Proving the
            domain is what earns a verified page, so the organisations people
            find on IIHub are the real ones.
          </SectionHeading>

          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            {FOR_ORGANISATIONS.map((card) => (
              <div key={card.title} className={`rounded-2xl border border-slate-200 ${PAPER} p-5`}>
                <h3 className={`font-heading text-lg font-semibold ${INK}`}>{card.title}</h3>
                <p className="mt-1 text-sm text-slate-600">{card.who}</p>
                <ul className="mt-4 space-y-2 border-t border-slate-200 pt-4">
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

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link href="/org/signup" className={`${BTN_PRIMARY} h-12 px-6 text-base`}>
              Register your organisation
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <Link href="/org/login" className={`${BTN_OUTLINE} h-12 px-6 text-base`}>
              Organisation sign in
            </Link>
          </div>
        </div>

        <OrgPagePreview />
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Trust                                                               */
/* ------------------------------------------------------------------ */

function Trust() {
  return (
    <section className={`${PAPER} py-16 sm:py-20`}>
      <div className={`${CONTAINER} grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr]`}>
        <div>
          <span className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#0B1020] text-[#FFB866]">
            <Icon name="shield" />
          </span>
          <SectionHeading eyebrow="Trust and security" title="Your account and your work stay protected.">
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
/* Final call to action                                                */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="bg-white px-3 pb-16 pt-6 sm:pb-24">
      <div className="relative isolate mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-[#0B1020] px-6 py-16 text-center sm:px-12 sm:py-24">
        <div aria-hidden="true" className={`absolute inset-x-0 top-0 h-1 ${TRICOLOR}`} />
        <div aria-hidden="true" className="absolute -left-20 -top-20 -z-10 h-72 w-72 rounded-full bg-[#FF9933]/20 blur-3xl" />
        <div aria-hidden="true" className="absolute -bottom-24 -right-16 -z-10 h-80 w-80 rounded-full bg-indigo-500/25 blur-3xl" />

        <h2 className="font-heading mx-auto max-w-3xl text-4xl font-semibold leading-[1.08] tracking-tight text-white text-balance sm:text-6xl">
          Upload one project. See who it reaches.
        </h2>
        <p className="mx-auto mt-6 max-w-xl text-base leading-7 text-slate-300 sm:text-lg">
          Create an account in a couple of minutes, build your profile, and
          share your first piece of work.
        </p>

        <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/signup" className={`${BTN_SAFFRON} h-12 px-8 text-base`}>
            Create your account
            <Icon name="arrow" className="h-5 w-5" />
          </Link>
          <Link href="/login" className={`${BTN_GHOST_DARK} h-12 px-8 text-base`}>
            Log in
          </Link>
        </div>

        <p className="mt-8 flex items-center justify-center gap-2 text-sm text-slate-400">
          <Icon name="lock" className="h-4 w-4 text-[#7DD3C0]" />
          {TRUST[0]}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Footer                                                              */
/* ------------------------------------------------------------------ */

function Footer() {
  return (
    <footer className={PAPER}>
      <div className={`h-px w-full ${TRICOLOR}`} aria-hidden="true" />
      <div className={`${CONTAINER} grid gap-10 py-12 sm:grid-cols-[1.4fr_1fr_1fr_1fr]`}>
        <div>
          <p className={`font-heading text-xl font-semibold ${INK}`}>I2HUB</p>
          <p className="mt-2 max-w-xs text-sm leading-6 text-slate-600">
            India Innovators Hub. One platform, complete innovation ecosystem.
          </p>
        </div>
        <nav aria-label="Footer: explore">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Explore</p>
          <ul className="mt-3 space-y-2 text-sm">
            {NAV_LINKS.slice(0, 5).map((link) => (
              <li key={link.href}>
                <a href={link.href} className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Footer: accounts">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Accounts</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/signup" className={`rounded font-semibold text-indigo-700 hover:text-indigo-900 ${FOCUS}`}>Sign up</Link></li>
            <li><Link href="/login" className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>Log in</Link></li>
            <li><Link href="/org/signup" className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>Register an organisation</Link></li>
            <li><Link href="/org/login" className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>Organisation sign in</Link></li>
          </ul>
        </nav>
        <nav aria-label="Footer: legal">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-500">Legal</p>
          <ul className="mt-3 space-y-2 text-sm">
            <li><Link href="/terms" className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>Terms</Link></li>
            <li><Link href="/privacy" className={`rounded text-slate-700 hover:text-[#0B1020] ${FOCUS}`}>Privacy</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <>
      <style>{MOTION_CSS}</style>
      <a
        href="#main"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900 focus:shadow-lg ${FOCUS_ON_DARK}`}
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
        <Who />
        <Why />
        <Ecosystem />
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
