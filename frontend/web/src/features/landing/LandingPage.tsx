import Link from 'next/link';

import { SITE_CONTACT, SITE_FULL_NAME, SITE_NAME, copyrightLine } from '@/shared/utils/site';

import AudienceTabs from './AudienceTabs';
import SignedInRedirect from './SignedInRedirect';
import EcosystemMap from './EcosystemMap';
import Growth from './Growth';
import InnovationCycle from './InnovationCycle';
import LandingNav from './LandingNav';
import OpportunitiesCatalog from './OpportunitiesCatalog';
import { LANDING_THEME_BOOTSTRAP, LANDING_THEME_ROOT_ID } from './landingTheme';
import './landing-theme.css';
import { FOR_ORGANISATIONS, ONE_UPLOAD } from './content';

/* ------------------------------------------------------------------ */
/* Design                                                              */
/*                                                                     */
/* Follows the IIHub prototype's pitch page: a light slate page, navy  */
/* text, indigo as the one accent with an indigo-to-teal gradient on   */
/* the headline, a small saffron eyebrow, and the animated radial      */
/* ecosystem network as the centrepiece. Fonts are the app's own:      */
/* Outfit for headings (`font-heading`), Inter for everything else.    */
/*                                                                     */
/* Kept short on purpose: sections are separated by whitespace, not    */
/* boxes. The motion is CSS only (see MOTION_CSS) and switches off for */
/* anyone who prefers reduced motion.                                  */
/* ------------------------------------------------------------------ */

const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600';
const FOCUS_ON_DARK =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BUTTON =
  'inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-xl px-6 text-sm font-semibold transition-colors duration-200';
const BTN_PRIMARY = `${BUTTON} ${FOCUS} bg-indigo-600 text-white shadow-lg shadow-indigo-600/25 hover:bg-indigo-700`;
const BTN_OUTLINE = `${BUTTON} ${FOCUS} border border-slate-300 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50`;
const BTN_CHAKRA = `${BUTTON} ${FOCUS} border border-blue-900/40 text-slate-50 ihub-enter-hub-button`;

const HEADLINE_GRADIENT =
  'linear-gradient(90deg, #4F46E5, #0D9488, #10B981, #4F46E5)';

const MOTION_CSS = `
@keyframes lp-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes lp-hub-in { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: scale(1); } }
@keyframes lp-node-in { from { opacity: 0; transform: translateY(12px) scale(0.95); } to { opacity: 1; transform: none; } }
@keyframes lp-spin { to { transform: rotate(360deg); } }
@keyframes lp-dash { from { stroke-dashoffset: 20; } to { stroke-dashoffset: 0; } }
@keyframes lp-pulse-ring { 0% { transform: scale(0.9); opacity: 0.45; } 80%, 100% { transform: scale(1.9); opacity: 0; } }
@keyframes lp-sheen { to { background-position: 200% 50%; } }
@keyframes lp-reveal { from { opacity: 0; transform: translateY(28px); } to { opacity: 1; transform: none; } }
@keyframes lp-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }

.lp-rise { animation: lp-rise 0.8s cubic-bezier(0.16, 1, 0.3, 1) both; }
.lp-swap { animation: lp-rise 0.45s cubic-bezier(0.16, 1, 0.3, 1) both; }
.lp-hub { transform-box: fill-box; transform-origin: center; animation: lp-hub-in 0.7s cubic-bezier(0.16, 1, 0.3, 1) both; }
.lp-node { transform-box: fill-box; transform-origin: center; opacity: 0; animation: lp-node-in 0.65s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
.lp-orbit { transform-box: fill-box; transform-origin: center; animation: lp-spin 60s linear infinite; }
.lp-flow { animation: lp-dash 1.4s linear infinite; }
.lp-pulse { transform-box: fill-box; transform-origin: center; animation: lp-pulse-ring 3.2s ease-out infinite; }
.lp-sheen { background-size: 200% 100%; animation: lp-sheen 7s linear infinite; }

/* Scroll-driven entrances: browsers without support simply show the content. */
@supports (animation-timeline: view()) {
  .lp-reveal { animation: lp-reveal linear both; animation-timeline: view(); animation-range: entry 0% entry 45%; }
  .lp-bar { transform-origin: left; animation: lp-grow linear both; animation-timeline: view(); animation-range: entry 10% entry 80%; }
}

@media (prefers-reduced-motion: reduce) {
  .lp-rise, .lp-swap, .lp-hub, .lp-orbit, .lp-flow, .lp-pulse, .lp-sheen, .lp-reveal, .lp-bar { animation: none !important; }
  .lp-node { opacity: 1; animation: none !important; }
}
`;

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  const indiaMapSrc =
    'https://lh3.googleusercontent.com/aida-public/AB6AXuD10IcIicx-wQmBqQ7Vel4P4oM1P9SKGqjXDZNw84rR6jVynh-8CNuKhumcOKHtaRdlbGcIIO6uYCAqrqhj4S5ZA_CoHVL0g4Ef2F17zyxGpDc8uge7vkK7s5mMLG98PRgOm9RL5XzYMZ86mRmQH0fp896yOlsu2LxyX0hZBhSWogGFIc5bt4bdOU7Udx5vcgy5EC2aHnxQBWKFxQay22ojAdTXZr_revg17CVd0n4onZTudddW2H8';
  const ecosystemBadges = [
    {
      label: 'Professional networks',
      className: 'ihub-map-badge--network',
      src: 'https://lh3.googleusercontent.com/aida-public/AB6AXuAeCRwyHawULCTNWRV0V-b-hpFgTh4eiynOqtCskxd4I_H6-J-k-xAffIlu3WzS4Myc505pe-01PLvR7sbKe1HVh5PYJPO4fxBvCDh9z-hG1CoDJQyxMj2bOhdATxZBdHAwk8iL7V_YppHPHFk5MEMrJV4jbILpQYRMnZ808gHEYB7X-jOWs2Z2N0hZxGYnsjt6LAoRxgURgbzRYSeJx0TgU2C1VWSsjjYi3-c5s8HzCn1VCkWoOBY',
    },
    {
      label: 'Career opportunities',
      className: 'ihub-map-badge--career',
      src: 'https://lh3.googleusercontent.com/aida-public/AB6AXuD7a3YZu3s8ybQ541VVE-SevMakTNS3HpmMAwakJzxG4JwPf87oBIIX4KOMfJuKNW__H-FfnxCZJ9fBDMJXQpxU-nbm_fSzo3PMEVNGkpYKwgN3xs_Ft4z3x9tL_qTSop8NzE5FHtGZnKaixZrVn7hNdzpcCJJe1vK3xQCW-3uFRfuH8t3XAWVeebrF_ttvVkZeL5n6pIUxXB2KNsM2q_lhb6PPVb4tmBqRwrVMdx_bKoS3z-N6vEk',
    },
    {
      label: 'Learning and research',
      className: 'ihub-map-badge--research',
      src: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCZBg9uFjly2GTDJ2le3O9ZeTbxW8ksnqDgEbnj-uVhyas6DnlQfYlilUaZZ0oXcV-B64mn6R0QRKW-yPleJt8eZYC8NSoaP288nmx9VSyj-G1QzNfus0F5G-g0nPUmxyudQH-1GgKNtsGY9qR-k0AIqE2LJhjIbEfse4vlHBG47pmAK6ueVqb2wXiQYUYKQ_A73jfuGcGA4AQhRsR8ssQzXyjfcL2_c9j1GEcBm6sZ9AftMECP1lo',
    },
    {
      label: 'Industry connections',
      className: 'ihub-map-badge--industry',
      src: 'https://lh3.googleusercontent.com/aida-public/AB6AXuCjYbwnkEvAO0xL1p-x2DZmK8k3irXubJVjs0HoedRo4kFWgS7zf5gOW6neUV2RHDv9dUfu45dqsRZlOvJcj0JodKZ8YiDzlIB_XKr2a4DNJbQzx_bJKqAwcVJw7ex9JwhsBAyKw1jt4soRAztvgifomkLj3CNg7vkaXUpf_GL9p8Ug9KvlXC9VabkIKD2SXvO6meqdVXtEtyy3cyoekLAf971DTb_ajHfNHzKMvI0Ib-A7E87IsA8',
    },
  ];

  return (
    <section className="ihub-hero relative isolate overflow-hidden bg-slate-50">
      <div aria-hidden="true" className="ihub-hero-glow ihub-hero-glow--saffron" />
      <div aria-hidden="true" className="ihub-hero-glow ihub-hero-glow--green" />

      <div
        className={`${CONTAINER} grid items-center gap-12 pb-14 pt-12 sm:pb-16 sm:pt-24 lg:grid-cols-2 lg:gap-16 lg:pb-24 lg:pt-28`}
      >
        <div className="ihub-hero-copy lp-rise text-left">
          <p
            className="ihub-flag-wordmark w-fit bg-clip-text text-left text-xs font-extrabold uppercase tracking-[0.22em] text-transparent sm:text-sm"
            style={{
              backgroundImage:
                'linear-gradient(90deg, #FF9933 0%, #FF9933 16%, #FFFFFF 50%, #138808 84%, #138808 100%)',
              backgroundClip: 'text',
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
            }}
          >
            INDIAN INNOVATORS HUB
          </p>

          <h1
            className="font-heading mt-6 max-w-2xl text-[2.3rem] font-extrabold leading-[1.06] tracking-tight text-slate-900 text-balance sm:text-6xl lg:text-6xl"
            style={{ animationDelay: '0.08s' }}
          >
            Where India&rsquo;s Next Innovators{' '}
            <span
              className="lp-sheen bg-clip-text text-transparent"
              style={{ backgroundImage: HEADLINE_GRADIENT }}
            >
              Get Discovered.
            </span>
          </h1>

          <p
            className="mt-6 max-w-2xl text-lg leading-8 text-slate-600"
            style={{ animationDelay: '0.16s' }}
          >
            Showcase your projects, get your Raw ideas verified and protected, and connect directly with the mentors, employers, incubator and funders who can take them further
          </p>

          <div
            className="mt-9 flex flex-col items-start gap-3 sm:flex-row"
            style={{ animationDelay: '0.24s' }}
          >
            <Link href="/signup" className={`${BTN_PRIMARY} h-12 px-6 text-base sm:px-7`}>
              Create your account
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link href="/login" className={`${BTN_CHAKRA} h-12 pl-12 pr-6 text-base sm:pl-14 sm:pr-7`}>
              Enter Hub
            </Link>
          </div>
        </div>

        <div
          className="ihub-map-stage relative flex min-h-[22rem] items-center justify-center sm:min-h-[30rem] lg:min-h-[34rem]"
          aria-hidden="true"
        >
          <div className="ihub-map-orbit ihub-map-orbit--outer" />
          <div className="ihub-map-orbit ihub-map-orbit--inner" />
          <div className="ihub-map-energy" />
          <div className="ihub-map-blast" />
          <div className="ihub-map-flash" />

          <div className="ihub-map-camera">
            <img
              className="ihub-map-image"
              src={indiaMapSrc}
              alt=""
              loading="eager"
              decoding="async"
            />
          </div>

          {ecosystemBadges.map((badge) => (
            <div key={badge.label} className={`ihub-map-badge ${badge.className}`}>
              <div className="ihub-map-badge-inner">
                <div className="ihub-map-badge-avatar">
                  <img src={badge.src} alt="" loading="eager" decoding="async" />
                </div>
                <span className="ihub-map-badge-label">{badge.label}</span>
              </div>
            </div>
          ))}

          <div className="ihub-map-logo-unit">
            <img
              className="ihub-map-logo"
              src="/india-map-hero/logo-hub.png"
              alt=""
              loading="eager"
              decoding="async"
            />
            <p className="ihub-map-tagline">Where Every Innovation Essential Comes Together</p>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem: the animated network (FRD FR-2.1)                        */
/* ------------------------------------------------------------------ */

function Ecosystem() {
  return (
    <section id="ecosystem" className="scroll-mt-24 bg-slate-50 pb-20 sm:pb-28">
      <div className={CONTAINER}>
        <div className="lp-reveal mx-auto max-w-2xl text-center">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-4xl">
            One platform. Complete innovation ecosystem.
          </h2>
          <p className="mt-4 text-base leading-7 text-slate-600">
            Seven pillars on a single network, from the first project to a
            funded venture. Connect, collaborate, create.
          </p>
        </div>

        <div className="mx-auto mt-10 w-full">
          <EcosystemMap />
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
    <section id="why" className="scroll-mt-24 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <div className="lp-reveal mx-auto max-w-3xl text-center">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-5xl">
            It starts with one upload. Then everything else connects to it.
          </h2>
          <p className="mt-5 text-base leading-7 text-slate-600">
            Your ideas, verified, connected and rewarded.
          </p>
        </div>

        <ol className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
          <span
            aria-hidden="true"
            className="absolute left-[16.6%] right-[16.6%] top-5 hidden h-px bg-primary/30 md:block"
          />
          {ONE_UPLOAD.map((step, i) => (
            <li key={step.title} className="lp-reveal relative text-center">
              <span className="relative mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white shadow-lg shadow-indigo-600/30 ring-8 ring-white">
                {i + 1}
              </span>
              <h3 className="font-heading mt-5 text-xl font-semibold text-slate-900">{step.title}</h3>
              <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-slate-600">{step.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Who it is for                                                       */
/* ------------------------------------------------------------------ */

function Who() {
  return (
    <section id="who" className="scroll-mt-24 bg-slate-50 py-20 sm:py-28">
      <div className={CONTAINER}>
        <div className="lp-reveal max-w-2xl">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-5xl">
            Pick who you are. See what you get.
          </h2>
        </div>
        <div className="mt-10">
          <AudienceTabs />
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
    <figure className="lp-reveal w-full">
      <div
        role="img"
        aria-label="Example of an organisation page on IIHub"
        className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10"
      >
        <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-4 py-3" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
          <span className="ml-3 rounded bg-white px-3 py-1 text-xs text-slate-500">iihub / company / acme-labs</span>
        </div>
        <div aria-hidden="true">
          <div className="h-24 bg-gradient-to-r from-indigo-700 via-indigo-600 to-sky-500" />
          <div className="px-6 pb-0">
            <span className="font-heading -mt-8 flex h-16 w-16 items-center justify-center rounded-xl border-4 border-white bg-slate-900 text-xl font-black text-white shadow-md">
              AL
            </span>
            <p className="font-heading mt-3 text-xl font-extrabold text-slate-900">Acme Labs</p>
            <p className="text-sm text-slate-600">Tools for builders</p>
            <p className="text-sm text-slate-500">Startup &middot; Software &middot; Bengaluru</p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              Domain verified
            </p>
            <div className="mt-4 flex gap-6 border-t border-slate-200 text-sm font-semibold">
              <span className="border-b-2 border-indigo-600 py-3 text-indigo-700">Home</span>
              <span className="py-3 text-slate-500">About</span>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-3 text-center text-xs text-slate-500">
        An example page. Every signed-in user can open yours.
      </figcaption>
    </figure>
  );
}

function Organisations() {
  return (
    <section id="organisations" className="scroll-mt-24 bg-slate-50 py-20 sm:py-28">
      <div className={`${CONTAINER} grid items-center gap-14 lg:grid-cols-2 lg:gap-20`}>
        <div className="lp-reveal">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-5xl">
            Your own page, verified by your own domain.
          </h2>
          <p className="mt-5 text-base leading-7 text-slate-600">
            Companies and colleges register with a work email. Proving the
            domain earns a verified page that everyone on IIHub can open.
          </p>

          <dl className="mt-8 space-y-5">
            {FOR_ORGANISATIONS.map((card) => (
              <div key={card.title}>
                <dt className="text-sm font-bold text-slate-900">{card.title}</dt>
                <dd className="mt-1 text-sm leading-6 text-slate-600">{card.who}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/org/signup" className={BTN_PRIMARY}>
              Register your organisation
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link href="/org/login" className={BTN_OUTLINE}>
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
/* Final call to action and footer                                     */
/* ------------------------------------------------------------------ */

function FinalCta() {
  const signUpButton = `${BUTTON} ${FOCUS_ON_DARK} h-12 px-7 text-base font-bold ihub-horizon-button ihub-horizon-button--primary`;
  const enterHubButton = `${BUTTON} ${FOCUS_ON_DARK} h-12 border px-7 text-base ihub-horizon-button ihub-horizon-button--secondary`;

  return (
    <section className="relative isolate overflow-hidden ihub-horizon py-24 text-center sm:py-32">
      <div
        aria-hidden="true"
        className="ihub-horizon-glow ihub-horizon-glow--saffron absolute -left-32 top-10 -z-10 h-96 w-96 rounded-full blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ihub-horizon-glow ihub-horizon-glow--gold absolute left-1/2 top-0 -z-10 h-80 w-[34rem] -translate-x-1/2 rounded-full blur-3xl"
      />
      <div
        aria-hidden="true"
        className="ihub-horizon-glow ihub-horizon-glow--green absolute -bottom-32 -right-32 -z-10 h-96 w-96 rounded-full blur-3xl"
      />

      <div className={CONTAINER}>
        <p className="lp-reveal ihub-horizon-eyebrow font-heading text-xs font-bold uppercase tracking-[0.34em]">
          THE INNOVATION HORIZON
        </p>
        <h2
          className="lp-reveal ihub-horizon-title font-heading mx-auto mt-6 max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight text-balance sm:text-6xl"
          style={{ animationDelay: '0.08s' }}
        >
          Where India&apos;s Boldest Ideas Become
          <br className="hidden sm:block" />{' '}
          <span className="ihub-horizon-gradient bg-clip-text text-transparent">
            Unstoppable Reality
          </span>
        </h2>
        <p
          className="ihub-horizon-copy mx-auto mt-6 max-w-2xl text-base leading-7 sm:text-lg"
          style={{ animationDelay: '0.16s' }}
        >
          Every breakthrough begins as a quiet sketch. Here, your work finds the stage, the partners, and the velocity to change the nation
        </p>
        <div
          className="lp-reveal mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row"
          style={{ animationDelay: '0.24s' }}
        >
          <Link href="/signup" className={signUpButton}>
            Sign Up Now
          </Link>
          <Link href="/login" className={enterHubButton}>
            Enter Hub
          </Link>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="bg-slate-900">
      <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-[#FF9933] via-white/60 to-[#128807]" />
      <div
        className={`${CONTAINER} flex flex-col gap-5 py-8 text-sm text-muted sm:flex-row sm:items-center sm:justify-between`}
      >
        <div className="space-y-1">
          <p>
            <span className="font-heading font-bold text-white">{SITE_NAME}</span> &ndash; {SITE_FULL_NAME}
          </p>
          <p className="text-xs text-slate-500" suppressHydrationWarning>
            {copyrightLine()}. Dedicated to Indian students, colleges and enterprises.
          </p>
          {SITE_CONTACT.email || SITE_CONTACT.phone ? (
            <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {SITE_CONTACT.email ? (
                <a href={`mailto:${SITE_CONTACT.email}`} className={`break-all rounded hover:text-white ${FOCUS_ON_DARK}`}>
                  {SITE_CONTACT.email}
                </a>
              ) : null}
              {SITE_CONTACT.phone ? (
                <a href={`tel:${SITE_CONTACT.phone}`} className={`rounded hover:text-white ${FOCUS_ON_DARK}`}>
                  {SITE_CONTACT.phone}
                </a>
              ) : null}
            </p>
          ) : null}
        </div>
        <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <Link href="/terms" className={`rounded hover:text-white ${FOCUS_ON_DARK}`}>
            Terms
          </Link>
          <Link href="/privacy" className={`rounded hover:text-white ${FOCUS_ON_DARK}`}>
            Privacy
          </Link>
          <Link href="/org/login" className={`rounded hover:text-white ${FOCUS_ON_DARK}`}>
            Organisation sign in
          </Link>
          <Link href="/login" className={`rounded hover:text-white ${FOCUS_ON_DARK}`}>
            Log in
          </Link>
          <Link href="/signup" className={`rounded font-semibold text-white ${FOCUS_ON_DARK}`}>
            Sign up
          </Link>
        </nav>
      </div>
    </footer>
  );
}

export default function LandingPage() {
  return (
    <div id={LANDING_THEME_ROOT_ID} className="landing-theme bg-slate-50" suppressHydrationWarning>
      <script dangerouslySetInnerHTML={{ __html: LANDING_THEME_BOOTSTRAP }} />
      <SignedInRedirect />
      <style>{MOTION_CSS}</style>
      <a
        href="#main"
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-slate-900 focus:shadow-lg ${FOCUS_ON_DARK}`}
      >
        Skip to content
      </a>
      <LandingNav />
      <main id="main">
        <Hero />
        <Ecosystem />
        <OpportunitiesCatalog />
        <Why />
        <Who />
        <Growth />
        <InnovationCycle />
        <Organisations />
        <FinalCta />
      </main>
      <Footer />
    </div>
  );
}
