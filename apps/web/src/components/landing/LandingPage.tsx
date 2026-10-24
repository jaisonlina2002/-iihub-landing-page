import Image from 'next/image';
import Link from 'next/link';

import AudienceTabs from './AudienceTabs';
import EcosystemMap from './EcosystemMap';
import {
  FOR_ORGANISATIONS,
  NAV_LINKS,
  ONE_UPLOAD,
  PILLARS,
  POST_DOMAINS,
  THREE_E,
} from './content';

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
const BTN_ON_DARK = `${BUTTON} ${FOCUS_ON_DARK} bg-white text-slate-900 hover:bg-slate-100`;

const HEADLINE_GRADIENT =
  'linear-gradient(90deg, #4F46E5, #0D9488, #10B981, #4F46E5)';

const MOTION_CSS = `
@keyframes lp-rise { from { opacity: 0; transform: translateY(18px); } to { opacity: 1; transform: none; } }
@keyframes lp-hub-in { from { opacity: 0; transform: scale(0.7); } to { opacity: 1; transform: scale(1); } }
@keyframes lp-node-in { from { opacity: 0; transform: translateY(12px) scale(0.95); } to { opacity: 1; transform: none; } }
@keyframes lp-spin { to { transform: rotate(360deg); } }
@keyframes lp-dash { from { stroke-dashoffset: 20; } to { stroke-dashoffset: 0; } }
@keyframes lp-pulse-ring { 0% { transform: scale(0.9); opacity: 0.45; } 80%, 100% { transform: scale(1.9); opacity: 0; } }
@keyframes lp-marquee { to { transform: translateX(-50%); } }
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
.lp-marquee { animation: lp-marquee 55s linear infinite; }
.lp-ticker:hover .lp-marquee { animation-play-state: paused; }
.lp-sheen { background-size: 200% 100%; animation: lp-sheen 7s linear infinite; }

/* Scroll-driven entrances: browsers without support simply show the content. */
@supports (animation-timeline: view()) {
  .lp-reveal { animation: lp-reveal linear both; animation-timeline: view(); animation-range: entry 0% entry 45%; }
  .lp-bar { transform-origin: left; animation: lp-grow linear both; animation-timeline: view(); animation-range: entry 10% entry 80%; }
}

@media (prefers-reduced-motion: reduce) {
  .lp-rise, .lp-swap, .lp-hub, .lp-orbit, .lp-flow, .lp-pulse, .lp-marquee, .lp-sheen, .lp-reveal, .lp-bar { animation: none !important; }
  .lp-node { opacity: 1; animation: none !important; }
}
`;

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md">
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

        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`cursor-pointer whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-slate-600 transition-colors duration-200 hover:text-slate-900 ${FOCUS}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className={`${BUTTON} ${FOCUS} min-h-[44px] px-3 text-slate-700 hover:text-slate-900 sm:px-4`}
          >
            Log in
          </Link>
          <Link href="/signup" className={`${BUTTON} ${FOCUS} min-h-[44px] bg-slate-900 px-4 text-white hover:bg-slate-800`}>
            Sign up free
          </Link>
        </div>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Hero                                                                */
/* ------------------------------------------------------------------ */

function Hero() {
  return (
    <section className="relative isolate overflow-hidden bg-slate-50">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 top-0 -z-10 h-[34rem] w-[60rem] -translate-x-1/2 rounded-full bg-indigo-200/40 blur-3xl"
      />

      <div className={`${CONTAINER} pb-16 pt-16 text-center sm:pt-24`}>
        <p
          className="lp-rise inline-block rounded-full border border-[#FF9933]/40 bg-[#FF9933]/10 px-4 py-1.5 text-xs font-bold uppercase tracking-[0.18em] text-amber-800"
        >
          India Innovators Hub
        </p>

        <h1
          className="lp-rise font-heading mx-auto mt-7 max-w-4xl text-[2.6rem] font-extrabold leading-[1.05] tracking-tight text-slate-900 text-balance sm:text-6xl lg:text-7xl"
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
          className="lp-rise mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-600"
          style={{ animationDelay: '0.16s' }}
        >
          Publish your projects and ideas, get them verified and protected,
          then connect with the mentors, institutions, employers and funders
          who can take them further.
        </p>

        <div
          className="lp-rise mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
          style={{ animationDelay: '0.24s' }}
        >
          <Link href="/signup" className={`${BTN_PRIMARY} h-12 px-7 text-base`}>
            Create your account
            <span aria-hidden="true">&rarr;</span>
          </Link>
          <Link href="#ecosystem" className={`${BTN_OUTLINE} h-12 px-7 text-base`}>
            Explore the ecosystem
          </Link>
        </div>

        <p className="lp-rise mt-6 text-sm text-slate-600" style={{ animationDelay: '0.32s' }}>
          Already a member?{' '}
          <Link href="/login" className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 hover:decoration-indigo-600 ${FOCUS}`}>
            Log in
          </Link>
          <span className="mx-3 text-slate-300" aria-hidden="true">
            |
          </span>
          Company or college?{' '}
          <Link href="/org/signup" className={`rounded font-semibold text-indigo-700 underline decoration-indigo-200 underline-offset-4 hover:decoration-indigo-600 ${FOCUS}`}>
            Register your organisation
          </Link>
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem: the animated network (FRD FR-2.1)                        */
/* ------------------------------------------------------------------ */

function Ecosystem() {
  return (
    <section id="ecosystem" className="scroll-mt-16 bg-slate-50 pb-20 sm:pb-28">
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

        {/* FR-2.4: the diagram from `sm` up, a plain numbered list below. */}
        <div className="mx-auto mt-10 hidden max-w-[40rem] sm:block">
          <EcosystemMap />
        </div>
        <ol className="mx-auto mt-8 grid max-w-sm grid-cols-2 gap-x-6 gap-y-3 sm:hidden">
          {PILLARS.map((p, i) => (
            <li key={p.name} className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                {i + 1}
              </span>
              {p.name}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Post types: a ticker (the prototype's spotlight strip)              */
/* ------------------------------------------------------------------ */

const POST_TYPES = POST_DOMAINS.flatMap((domain) => domain.items);

function Posts() {
  const row = (hidden: boolean) => (
    <ul
      aria-hidden={hidden ? 'true' : undefined}
      aria-label={hidden ? undefined : 'The 15 post types'}
      className="flex shrink-0 items-center"
    >
      {POST_TYPES.map((type) => (
        <li key={type} className="flex items-center whitespace-nowrap text-sm font-semibold text-white">
          {type}
          <span aria-hidden="true" className="mx-6 text-[#FF9933]">
            &bull;
          </span>
        </li>
      ))}
    </ul>
  );

  return (
    <section id="posts" className="bg-slate-900 py-5" aria-label="What you can post">
      <div className="lp-ticker flex items-center gap-8 overflow-hidden">
        <p className="hidden shrink-0 pl-8 text-xs font-bold uppercase tracking-[0.18em] text-[#FFB866] md:block">
          What you can post
        </p>
        <div className="flex overflow-hidden">
          <div className="lp-marquee flex shrink-0">
            {row(false)}
            {row(true)}
          </div>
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
    <section id="why" className="scroll-mt-16 bg-white py-20 sm:py-28">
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
            className="absolute left-[16.6%] right-[16.6%] top-5 hidden h-px bg-gradient-to-r from-indigo-200 via-indigo-400 to-indigo-200 md:block"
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
    <section id="who" className="scroll-mt-16 bg-slate-50 py-20 sm:py-28">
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
/* How you grow: the 3E model                                          */
/* ------------------------------------------------------------------ */

const E_BARS = ['bg-sky-400', 'bg-indigo-400', 'bg-indigo-600'] as const;

function Growth() {
  return (
    <section id="growth" className="scroll-mt-16 bg-white py-20 sm:py-28">
      <div className={CONTAINER}>
        <div className="lp-reveal mx-auto max-w-3xl text-center">
          <h2 className="font-heading text-3xl font-bold tracking-tight text-slate-900 text-balance sm:text-5xl">
            Learn. Get exposure. Gain experience.
          </h2>
          <p className="mt-5 text-base leading-7 text-slate-600">
            IIHub follows the 70:20:10 model: a little formal learning, more
            from other people, and most of it from doing real work.
          </p>
        </div>

        <div
          className="lp-bar mx-auto mt-12 flex h-3.5 max-w-4xl overflow-hidden rounded-full"
          role="img"
          aria-label="Learning mix: 10 percent education, 20 percent exposure, 70 percent experience"
        >
          {THREE_E.map((e, i) => (
            <span key={e.name} style={{ width: `${e.share}%` }} className={E_BARS[i]} />
          ))}
        </div>

        <ul className="mx-auto mt-8 grid max-w-4xl gap-8 md:grid-cols-[1fr_2fr_7fr] md:gap-6">
          {THREE_E.map((e) => (
            <li key={e.name} className="lp-reveal">
              <p className="font-heading text-4xl font-extrabold text-slate-900">
                {e.share}
                <span className="text-xl text-indigo-600">%</span>
              </p>
              <p className="mt-1 text-sm font-bold text-slate-900">{e.name}</p>
              <p className="mt-1 text-sm leading-6 text-slate-600">{e.line}</p>
            </li>
          ))}
        </ul>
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
          <span className="ml-3 rounded bg-white px-3 py-1 text-[11px] text-slate-500">iihub / company / acme-labs</span>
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
    <section id="organisations" className="scroll-mt-16 bg-slate-50 py-20 sm:py-28">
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
  return (
    <section className="relative isolate overflow-hidden bg-slate-900 py-20 text-center sm:py-28">
      <div
        aria-hidden="true"
        className="absolute left-1/2 top-0 -z-10 h-80 w-[44rem] -translate-x-1/2 rounded-full bg-indigo-500/25 blur-3xl"
      />
      <div className={CONTAINER}>
        <h2 className="lp-reveal font-heading mx-auto max-w-3xl text-3xl font-extrabold tracking-tight text-white text-balance sm:text-5xl">
          Upload one project. See who it reaches.
        </h2>
        <p className="mx-auto mt-5 max-w-lg text-base leading-7 text-slate-300">
          Create an account in a couple of minutes and share your first piece
          of work.
        </p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Link href="/signup" className={`${BTN_ON_DARK} h-12 px-7 text-base`}>
            Create your account
            <span aria-hidden="true">&rarr;</span>
          </Link>
          <Link
            href="/login"
            className={`${BUTTON} ${FOCUS_ON_DARK} h-12 border border-white/25 px-7 text-base text-white hover:bg-white/10`}
          >
            Log in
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
        className={`${CONTAINER} flex flex-col gap-5 py-8 text-sm text-slate-400 sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <span className="font-heading font-bold text-white">I2HUB</span> &ndash; India Innovators Hub
        </p>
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
        <Ecosystem />
        <Posts />
        <Why />
        <Who />
        <Growth />
        <Organisations />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
