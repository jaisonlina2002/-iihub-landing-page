import Image from 'next/image';
import Link from 'next/link';

import AudienceTabs from './AudienceTabs';
import EcosystemMap from './EcosystemMap';
import HeroCanvas from './HeroCanvas';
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

/* ------------------------------------------------------------------ */
/* Design                                                              */
/*                                                                     */
/* Editorial and restrained. A serif display face for headlines and    */
/* numerals (`font-display`), Inter for everything else. Warm paper    */
/* and near-black ink; saffron is the single accent, used sparingly.   */
/* Structure comes from whitespace and hairline rules, not from cards, */
/* pills or gradients.                                                 */
/*                                                                     */
/* Order follows FRD 3.2 and the prototype's pitch page.               */
/* ------------------------------------------------------------------ */

const MUTED = '#5A6070';
const SAFFRON_TEXT = '#B45F06'; // saffron dark enough for small text on paper (4.5:1)

const CONTAINER = 'mx-auto w-full max-w-[72rem] px-6 sm:px-10';
const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#101318]';
const FOCUS_ON_DARK =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

const BUTTON =
  'inline-flex min-h-[48px] cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-lg px-6 text-sm font-semibold transition-colors duration-200';
const BTN_INK = `${BUTTON} ${FOCUS} bg-[#101318] text-white hover:bg-[#262B35]`;
const BTN_LIGHT = `${BUTTON} ${FOCUS_ON_DARK} bg-[#F5F1E8] text-[#101318] hover:bg-white`;
const BTN_LINE_DARK = `${BUTTON} ${FOCUS_ON_DARK} border border-white/30 text-white hover:bg-white/10`;

const LABEL = 'text-xs font-semibold uppercase tracking-[0.18em]';

/* ------------------------------------------------------------------ */
/* Shared pieces                                                       */
/* ------------------------------------------------------------------ */

function Heading({
  label,
  children,
  dark = false,
}: {
  label: string;
  children: React.ReactNode;
  dark?: boolean;
}) {
  return (
    <div>
      <p className={`${LABEL} ${dark ? 'text-[#F29A38]' : ''}`} style={dark ? undefined : { color: SAFFRON_TEXT }}>
        {label}
      </p>
      <h2
        className={`font-display mt-5 text-[2.75rem] leading-[1.02] tracking-[-0.015em] text-balance sm:text-6xl ${
          dark ? 'text-white' : 'text-[#101318]'
        }`}
      >
        {children}
      </h2>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Header                                                              */
/* ------------------------------------------------------------------ */

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-[#101318]/10 bg-[#F5F1E8]/90 backdrop-blur">
      <div className={`${CONTAINER} flex h-[4.5rem] items-center justify-between gap-6`}>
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

        <nav aria-label="Primary" className="hidden items-center gap-7 xl:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`cursor-pointer whitespace-nowrap rounded text-sm font-medium text-[#101318]/70 transition-colors duration-200 hover:text-[#101318] ${FOCUS}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-4">
          <Link
            href="/login"
            className={`rounded text-sm font-semibold text-[#101318] hover:underline hover:underline-offset-4 ${FOCUS}`}
          >
            Log in
          </Link>
          <Link href="/signup" className={`${BTN_INK} min-h-[44px] px-5`}>
            Sign up free
          </Link>
        </div>
      </div>

      <nav
        aria-label="Primary"
        className="flex gap-6 overflow-x-auto border-t border-[#101318]/10 px-6 py-3 [scrollbar-width:none] xl:hidden [&::-webkit-scrollbar]:hidden"
      >
        {NAV_LINKS.map((link) => (
          <a
            key={link.href}
            href={link.href}
            className={`shrink-0 whitespace-nowrap rounded text-[13px] font-medium text-[#101318]/70 hover:text-[#101318] ${FOCUS}`}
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

function Hero() {
  return (
    <section className="bg-[#F5F1E8]">
      <div className={`${CONTAINER} grid items-center gap-16 pb-20 pt-14 sm:pt-20 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 lg:pb-28 lg:pt-24`}>
        <div>
          <p className={LABEL} style={{ color: SAFFRON_TEXT }}>
            India Innovators Hub
          </p>

          <h1 className="font-display mt-6 text-[3.4rem] leading-[0.98] tracking-[-0.02em] text-[#101318] text-balance sm:text-7xl lg:text-[5.4rem]">
            Where India&rsquo;s next innovators get <em className="italic">discovered.</em>
          </h1>

          <p className="mt-8 max-w-lg text-lg leading-8" style={{ color: MUTED }}>
            Publish your projects, thesis and startup ideas. Get them verified
            and protected. Then connect with the mentors, institutions, labs,
            employers and funders who can take them further.
          </p>

          <div className="mt-10 flex flex-col gap-4 sm:flex-row sm:items-center">
            <Link href="/signup" className={BTN_INK}>
              Create your account
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link
              href="#who"
              className={`rounded text-sm font-semibold text-[#101318] underline decoration-[#101318]/30 underline-offset-[6px] hover:decoration-[#101318] ${FOCUS}`}
            >
              See what it does for you
            </Link>
          </div>

          <p className="mt-8 text-sm leading-6" style={{ color: MUTED }}>
            Already a member?{' '}
            <Link href="/login" className={`rounded font-semibold text-[#101318] underline underline-offset-4 ${FOCUS}`}>
              Log in
            </Link>
            <span className="mx-3 text-[#101318]/25" aria-hidden="true">
              /
            </span>
            Company or college?{' '}
            <Link href="/org/signup" className={`rounded font-semibold text-[#101318] underline underline-offset-4 ${FOCUS}`}>
              Register your organisation
            </Link>
          </p>
        </div>

        <HeroCanvas />
      </div>

      {/* Facts about the product, not usage numbers. */}
      <div className="border-t border-[#101318]/12">
        <dl className={`${CONTAINER} grid grid-cols-2 gap-y-8 py-10 lg:grid-cols-4`}>
          {FACTS.map((fact) => (
            <div key={fact.label} className="lg:border-l lg:border-[#101318]/12 lg:pl-8 lg:first:border-l-0 lg:first:pl-0">
              <dd className="font-display text-6xl leading-none text-[#101318]">{fact.value}</dd>
              <dt className="mt-3 max-w-[14rem] text-sm leading-5" style={{ color: MUTED }}>
                {fact.label}
              </dt>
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
    <section id="who" className="scroll-mt-20 bg-white py-24 sm:py-32">
      <div className={CONTAINER}>
        <Heading label="Who it is for">
          Pick who you are.
          <br />
          See what you get.
        </Heading>

        <div className="mt-14">
          <AudienceTabs />
        </div>

        {/* FR-2.3: the stakeholder value matrix. */}
        <div className="mt-24">
          <p className={LABEL} style={{ color: MUTED }}>
            Stakeholder value matrix
          </p>
          <ul className="mt-6 grid border-t border-[#101318]/12 sm:grid-cols-2 lg:grid-cols-4">
            {STAKEHOLDERS.map((s) => (
              <li key={s.name} className="border-b border-[#101318]/12 py-6 sm:pr-6">
                <p className="font-display text-2xl text-[#101318]">{s.name}</p>
                <p className="mt-1.5 text-sm leading-6" style={{ color: MUTED }}>
                  {s.gets.join(' · ')}
                </p>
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
    <section id="why" className="scroll-mt-20 bg-[#101318] py-24 sm:py-32">
      <div className={`${CONTAINER} grid gap-16 lg:grid-cols-[1fr_1fr] lg:gap-24`}>
        <div>
          <Heading label="How it starts" dark>
            One upload. Then everything else connects to it.
          </Heading>
          <p className="mt-8 max-w-md text-lg leading-8 text-white/70">
            Today a student&rsquo;s project sits in one place, the resume in
            another, and opportunities in a dozen more. On IIHub, one verified
            upload is what makes internships, funding, industry challenges and
            shared labs reachable.
          </p>
        </div>

        <ol className="divide-y divide-white/15 self-start border-y border-white/15">
          {ONE_UPLOAD.map((step, i) => (
            <li key={step.title} className="grid grid-cols-[3.5rem_1fr] gap-4 py-8">
              <span className="font-display text-3xl leading-none text-[#F29A38]">0{i + 1}</span>
              <div>
                <h3 className="text-lg font-semibold text-white">{step.title}</h3>
                <p className="mt-2 text-[15px] leading-7 text-white/65">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>

      <p className="font-display mt-20 px-6 text-center text-4xl leading-tight text-white sm:text-6xl">
        Your ideas. <em className="italic text-[#F29A38]">Verified.</em> Connected. Rewarded.
      </p>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Ecosystem                                                           */
/* ------------------------------------------------------------------ */

function Ecosystem() {
  return (
    <section id="ecosystem" className="scroll-mt-20 bg-[#F5F1E8] py-24 sm:py-32">
      <div className={`${CONTAINER} grid items-start gap-16 lg:grid-cols-[1fr_1.1fr] lg:gap-20`}>
        <div className="lg:sticky lg:top-28">
          <Heading label="One platform, complete ecosystem">
            Seven pillars on a single network.
          </Heading>
          <p className="mt-8 max-w-md text-lg leading-8" style={{ color: MUTED }}>
            Connect, collaborate, create. A person can move from research to a
            funded venture without starting over, because every pillar is on
            the same network.
          </p>
          {/* FR-2.1: the diagram. Below lg the list on the right carries the same information (FR-2.4). */}
          <div className="mt-12 hidden max-w-md lg:block">
            <EcosystemMap />
          </div>
        </div>

        <ol className="border-t border-[#101318]/15">
          {PILLARS.map((pillar, i) => (
            <li
              key={pillar.name}
              className="grid grid-cols-[3rem_1fr] gap-4 border-b border-[#101318]/15 py-7 sm:grid-cols-[4rem_1fr]"
            >
              <span className="font-display text-3xl leading-none" style={{ color: SAFFRON_TEXT }}>
                {String(i + 1).padStart(2, '0')}
              </span>
              <div>
                <h3 className="font-display text-3xl leading-none text-[#101318]">{pillar.name}</h3>
                <p className="mt-3 text-[15px] leading-7" style={{ color: MUTED }}>
                  {pillar.items.join(' · ')}
                </p>
              </div>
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

function Growth() {
  return (
    <section id="growth" className="scroll-mt-20 bg-white py-24 sm:py-32">
      <div className={CONTAINER}>
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-end lg:gap-24">
          <Heading label="How you grow">
            Learn. Get exposure. Gain experience.
          </Heading>
          <p className="max-w-md text-lg leading-8" style={{ color: MUTED }}>
            IIHub follows the 70:20:10 model: a little formal learning, more
            from other people, and most of it from doing real work. The
            platform is built to give you all three.
          </p>
        </div>

        <ul className="mt-16 grid gap-12 border-t border-[#101318]/15 pt-12 md:grid-cols-3 md:gap-10">
          {THREE_E.map((e) => (
            <li key={e.name}>
              <p className="font-display text-[7rem] leading-[0.85] text-[#101318] sm:text-[8.5rem]">
                {e.share}
                <span className="text-4xl" style={{ color: SAFFRON_TEXT }}>
                  %
                </span>
              </p>
              <p className={`${LABEL} mt-6`} style={{ color: MUTED }}>
                {e.number}. {e.name}
              </p>
              <p className="font-display mt-2 text-3xl leading-tight text-[#101318]">{e.line}</p>
              <ul className="mt-5 space-y-2 text-[15px] leading-6" style={{ color: MUTED }}>
                {e.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
              <p className="mt-5 text-sm font-semibold" style={{ color: SAFFRON_TEXT }}>
                {e.result}
              </p>
            </li>
          ))}
        </ul>

        <div
          className="mt-14 flex h-1.5 overflow-hidden rounded-full"
          role="img"
          aria-label="Learning mix: 10 percent education, 20 percent exposure, 70 percent experience"
        >
          <span style={{ width: '10%', background: '#C9C2B2' }} />
          <span style={{ width: '20%', background: '#8E8774' }} />
          <span style={{ width: '70%', background: '#E07B16' }} />
        </div>

        <div className="mt-24 grid gap-16 lg:grid-cols-2 lg:gap-24">
          <div>
            <h3 className="font-display text-4xl leading-tight text-[#101318]">
              How 3E shows up on IIHub
            </h3>
            <ul className="mt-8 divide-y divide-[#101318]/12 border-y border-[#101318]/12">
              {THREE_E_IN_IIHUB.map((item) => (
                <li key={item.name} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-4">
                  <span className="text-base font-semibold text-[#101318]">{item.name}</span>
                  <span className="text-sm" style={{ color: MUTED }}>
                    {item.note}
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="font-display text-4xl leading-tight text-[#101318]">
              A student&rsquo;s journey
            </h3>
            <ol className="mt-8 divide-y divide-[#101318]/12 border-y border-[#101318]/12">
              {JOURNEY.map((step, i) => (
                <li key={step} className="flex items-baseline gap-5 py-4">
                  <span className="font-display w-8 text-2xl leading-none" style={{ color: SAFFRON_TEXT }}>
                    {i + 1}
                  </span>
                  <span className="text-base font-semibold text-[#101318]">{step}</span>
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

function Posts() {
  return (
    <section id="posts" className="scroll-mt-20 bg-[#F5F1E8] py-24 sm:py-32">
      <div className={CONTAINER}>
        <div className="grid gap-10 lg:grid-cols-[1fr_1fr] lg:items-end lg:gap-24">
          <Heading label="Post types">
            Fifteen kinds of post, one shared feed.
          </Heading>
          <p className="max-w-md text-lg leading-8" style={{ color: MUTED }}>
            Whatever you are working on or looking for, there is a post type
            for it. Every type shows up in the same feed and uses the same
            search and application flow.
          </p>
        </div>

        <div className="mt-16 grid gap-x-10 gap-y-12 sm:grid-cols-2 lg:grid-cols-4">
          {POST_DOMAINS.map((domain) => (
            <div key={domain.title} className="border-t-2 border-[#101318] pt-5">
              <h3 className="font-display text-3xl leading-none text-[#101318]">{domain.title}</h3>
              <p className="mt-3 text-sm leading-6" style={{ color: MUTED }}>
                {domain.blurb}
              </p>
              <ul className="mt-6 divide-y divide-[#101318]/12 border-t border-[#101318]/12 text-[15px] font-medium text-[#101318]">
                {domain.items.map((item) => (
                  <li key={item} className="py-3">
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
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
    <figure className="w-full">
      <div
        role="img"
        aria-label="Example of an organisation page on IIHub"
        className="overflow-hidden rounded-xl bg-white shadow-[0_40px_80px_-30px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-center gap-1.5 border-b border-[#101318]/10 bg-[#F5F1E8] px-4 py-3" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-[#101318]/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#101318]/20" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#101318]/20" />
          <span className="ml-3 rounded bg-white px-3 py-1 text-[11px] text-[#5A6070]">
            iihub / company / acme-labs
          </span>
        </div>
        <div aria-hidden="true">
          <div className="h-28 bg-[#E07B16]" />
          <div className="px-7 pb-0">
            <span className="font-display -mt-9 flex h-[4.5rem] w-[4.5rem] items-center justify-center rounded-lg border-4 border-white bg-[#101318] text-3xl text-white">
              AL
            </span>
            <p className="font-display mt-4 text-3xl leading-none text-[#101318]">Acme Labs</p>
            <p className="mt-2 text-sm text-[#5A6070]">Tools for builders</p>
            <p className="mt-1 text-sm text-[#5A6070]">Startup &middot; Software &middot; Bengaluru</p>
            <p className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-[#1B6B3A]">
              <span className="h-2 w-2 rounded-full bg-[#1B6B3A]" />
              Domain verified
            </p>
            <div className="mt-5 flex gap-7 border-t border-[#101318]/10 text-sm font-semibold">
              <span className="border-b-2 border-[#101318] py-3 text-[#101318]">Home</span>
              <span className="py-3 text-[#5A6070]">About</span>
            </div>
          </div>
        </div>
      </div>
      <figcaption className="mt-4 text-xs text-white/50">
        An example page. Every signed-in user can open yours.
      </figcaption>
    </figure>
  );
}

function Organisations() {
  return (
    <section id="organisations" className="scroll-mt-20 bg-[#101318] py-24 sm:py-32">
      <div className={`${CONTAINER} grid items-center gap-16 lg:grid-cols-[1fr_0.9fr] lg:gap-20`}>
        <div>
          <Heading label="For organisations and institutions" dark>
            Your own page, verified by your own domain.
          </Heading>
          <p className="mt-8 max-w-lg text-lg leading-8 text-white/70">
            Companies and colleges register with a work email. Proving the
            domain is what earns a verified page, so the organisations people
            find on IIHub are the real ones.
          </p>

          <div className="mt-12 grid gap-10 sm:grid-cols-2">
            {FOR_ORGANISATIONS.map((card) => (
              <div key={card.title} className="border-t border-white/20 pt-5">
                <h3 className="font-display text-3xl leading-none text-white">{card.title}</h3>
                <p className="mt-3 text-sm leading-6 text-white/55">{card.who}</p>
                <ul className="mt-5 space-y-3 text-[15px] leading-6 text-white/80">
                  {card.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="mt-12 flex flex-col gap-3 sm:flex-row">
            <Link href="/org/signup" className={BTN_LIGHT}>
              Register your organisation
              <span aria-hidden="true">&rarr;</span>
            </Link>
            <Link href="/org/login" className={BTN_LINE_DARK}>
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
    <section className="bg-white py-20">
      <div className={CONTAINER}>
        <p className={LABEL} style={{ color: SAFFRON_TEXT }}>
          Trust and security
        </p>
        <ul className="mt-6 grid border-t border-[#101318]/12 sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((item) => (
            <li
              key={item}
              className="border-b border-[#101318]/12 py-6 text-[15px] font-medium leading-6 text-[#101318] lg:border-b-0 lg:border-l lg:px-6 lg:first:border-l-0 lg:first:pl-0"
            >
              {item}
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-xl text-sm leading-6" style={{ color: MUTED }}>
          The server decides who you are and what you can do. Nothing
          sensitive depends on what the browser claims.
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Final call to action                                                */
/* ------------------------------------------------------------------ */

function FinalCta() {
  return (
    <section className="bg-[#F5F1E8] py-28 sm:py-40">
      <div className={`${CONTAINER} text-center`}>
        <h2 className="font-display mx-auto max-w-4xl text-[3.25rem] leading-[0.98] tracking-[-0.02em] text-[#101318] text-balance sm:text-8xl">
          Upload one project. <em className="italic">See who it reaches.</em>
        </h2>
        <p className="mx-auto mt-8 max-w-lg text-lg leading-8" style={{ color: MUTED }}>
          Create an account in a couple of minutes, build your profile, and
          share your first piece of work.
        </p>
        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <Link href="/signup" className={BTN_INK}>
            Create your account
            <span aria-hidden="true">&rarr;</span>
          </Link>
          <Link
            href="/login"
            className={`rounded text-sm font-semibold text-[#101318] underline decoration-[#101318]/30 underline-offset-[6px] hover:decoration-[#101318] ${FOCUS}`}
          >
            Log in
          </Link>
        </div>
        <p className="mt-8 text-sm" style={{ color: MUTED }}>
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
  const column = 'text-xs font-semibold uppercase tracking-[0.18em] text-white/45';
  const item = `rounded text-sm text-white/75 hover:text-white ${FOCUS_ON_DARK}`;
  return (
    <footer className="bg-[#101318]">
      <div aria-hidden="true" className="h-px w-full bg-gradient-to-r from-[#FF9933] via-white/60 to-[#128807]" />
      <div className={`${CONTAINER} grid gap-12 py-16 sm:grid-cols-[1.5fr_1fr_1fr_1fr]`}>
        <div>
          <p className="font-display text-4xl text-white">I2HUB</p>
          <p className="mt-3 max-w-xs text-sm leading-6 text-white/60">
            India Innovators Hub. One platform, complete innovation ecosystem.
          </p>
        </div>
        <nav aria-label="Footer: explore">
          <p className={column}>Explore</p>
          <ul className="mt-4 space-y-3">
            {NAV_LINKS.slice(0, 5).map((link) => (
              <li key={link.href}>
                <a href={link.href} className={item}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label="Footer: accounts">
          <p className={column}>Accounts</p>
          <ul className="mt-4 space-y-3">
            <li><Link href="/signup" className={item}>Sign up</Link></li>
            <li><Link href="/login" className={item}>Log in</Link></li>
            <li><Link href="/org/signup" className={item}>Register an organisation</Link></li>
            <li><Link href="/org/login" className={item}>Organisation sign in</Link></li>
          </ul>
        </nav>
        <nav aria-label="Footer: legal">
          <p className={column}>Legal</p>
          <ul className="mt-4 space-y-3">
            <li><Link href="/terms" className={item}>Terms</Link></li>
            <li><Link href="/privacy" className={item}>Privacy</Link></li>
          </ul>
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
        className={`sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-[#101318] focus:shadow-lg ${FOCUS_ON_DARK}`}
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
