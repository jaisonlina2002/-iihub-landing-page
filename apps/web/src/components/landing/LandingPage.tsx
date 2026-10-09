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

const CONTAINER = 'mx-auto w-full max-w-6xl px-5 sm:px-8';
const FOCUS =
  'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-navy';

const BTN_BASE = `inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors duration-200 ${FOCUS}`;
const BTN_PRIMARY = `${BTN_BASE} bg-brand-navy text-white hover:bg-brand-ink`;
const BTN_OUTLINE = `${BTN_BASE} border border-slate-300 bg-white text-brand-ink hover:border-brand-navy hover:bg-brand-mist`;

function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-semibold text-brand-rust">{eyebrow}</p>
      <h2 className="font-heading mt-2 text-3xl font-semibold text-brand-ink text-balance sm:text-4xl">
        {title}
      </h2>
      {children ? (
        <p className="mt-4 text-base leading-7 text-slate-600">{children}</p>
      ) : null}
    </div>
  );
}

function Header() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className={`${CONTAINER} flex h-16 items-center justify-between`}>
        <Link href="/" className={`rounded ${FOCUS}`} aria-label="IIHUB home">
          <Image
            src="/iihub-logo.png"
            alt="IIHUB - Indian Innovators Hub"
            width={613}
            height={267}
            priority
            className="h-10 w-auto"
          />
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          {NAV_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className={`cursor-pointer rounded text-sm font-medium text-slate-700 transition-colors duration-200 hover:text-brand-navy ${FOCUS}`}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Link href="/login" className={`${BTN_OUTLINE} px-4`}>
            Log in
          </Link>
          <Link
            href="/signup"
            className={`${BTN_PRIMARY} hidden px-4 sm:inline-flex`}
          >
            Sign up
          </Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="bg-brand-mist">
      <div
        className={`${CONTAINER} grid items-center gap-12 py-16 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:py-24`}
      >
        <div>
          <p className="inline-flex items-center gap-2 rounded-full border border-slate-300 bg-white px-3 py-1 text-sm font-medium text-brand-ink">
            <span
              className="h-2 w-2 rounded-full bg-brand-green"
              aria-hidden="true"
            />
            Connect &middot; Collaborate &middot; Create
          </p>
          <h1 className="font-heading mt-6 text-4xl font-semibold leading-tight text-brand-ink text-balance sm:text-5xl lg:text-[3.4rem]">
            One place for India&rsquo;s innovators, institutions and
            opportunities.
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-8 text-slate-700">
            IIHUB brings students, researchers, mentors, companies and
            universities onto a single platform. Share your work, find the right
            people and turn ideas into projects, jobs and ventures.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className={`${BTN_PRIMARY} h-12 px-6 text-base`}
            >
              Create your account
              <Icon name="arrow" className="h-5 w-5" />
            </Link>
            <Link
              href="#platform"
              className={`${BTN_OUTLINE} h-12 px-6 text-base`}
            >
              See what&rsquo;s inside
            </Link>
          </div>
        </div>

        {/* Illustrative example of a post - labelled as such, no fake metrics. */}
        <div className="relative isolate">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Example post
            </p>
            <h2 className="mt-3 text-xl font-semibold text-brand-ink">
              Low-cost soil sensor network for small farms
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              A PG project with a working prototype, looking for a mentor and a
              pilot partner.
            </p>
            <ul className="mt-4 flex flex-wrap gap-2" aria-label="Post details">
              {['Research & Projects', 'Ready to Patent', 'NDA protected'].map(
                (tag) => (
                  <li
                    key={tag}
                    className="rounded-md bg-brand-mist px-2.5 py-1 text-xs font-medium text-brand-ink"
                  >
                    {tag}
                  </li>
                )
              )}
            </ul>
            <div className="mt-5 flex items-center gap-3 border-t border-slate-100 pt-4">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-navy text-white">
                <Icon name="user" className="h-5 w-5" />
              </span>
              <div className="text-sm">
                <p className="font-medium text-brand-ink">
                  Student &middot; Researcher
                </p>
                <p className="flex items-center gap-1 text-slate-600">
                  <Icon name="check" className="h-4 w-4 text-brand-green" />
                  Verified institution
                </p>
              </div>
            </div>
          </div>
          <div
            className="absolute -bottom-3 -right-3 -z-10 h-full w-full rounded-2xl bg-brand-orange/80"
            aria-hidden="true"
          />
        </div>
      </div>
    </section>
  );
}

function Who() {
  return (
    <section id="who" className="scroll-mt-20 bg-white py-16 sm:py-24">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Who it is for"
          title="Built for people and for organisations"
        >
          Individuals use one profile for everything they do. Organisations get
          their own profile and dashboard.
        </SectionHeading>

        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 p-6 sm:p-8">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-mist text-brand-navy">
              <Icon name="user" />
            </span>
            <h3 className="mt-4 text-xl font-semibold text-brand-ink">
              Individuals
            </h3>
            <p className="mt-2 text-slate-600">
              One account, five personas. Switch context, not login.
            </p>
            <ul className="mt-6 divide-y divide-slate-100">
              {PERSONAS.map((p) => (
                <li
                  key={p.name}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 py-3"
                >
                  <span className="font-medium text-brand-ink">{p.name}</span>
                  <span className="text-sm text-slate-600">{p.note}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 p-6 sm:p-8">
            <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-mist text-brand-navy">
              <Icon name="building" />
            </span>
            <h3 className="mt-4 text-xl font-semibold text-brand-ink">
              Organisations
            </h3>
            <p className="mt-2 text-slate-600">
              Verified profiles with a dashboard to manage people and posts.
            </p>
            <ul className="mt-6 divide-y divide-slate-100">
              {ORGANISATIONS.map((o) => (
                <li key={o.name} className="py-3">
                  <p className="font-medium text-brand-ink">{o.name}</p>
                  <p className="text-sm text-slate-600">{o.note}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

function Posts() {
  return (
    <section id="posts" className="scroll-mt-20 bg-brand-mist py-16 sm:py-24">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="What you can share"
          title="15 post types, one common format"
        >
          Whatever you are working on, there is a post type for it, and every
          type works with the same feed, search and application flow.
        </SectionHeading>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {POST_DOMAINS.map((domain) => (
            <div
              key={domain.title}
              className="rounded-xl border border-slate-200 bg-white p-5"
            >
              <h3 className="text-base font-semibold text-brand-ink">
                {domain.title}
              </h3>
              <p className="mt-1 text-sm text-slate-600">{domain.blurb}</p>
              <ul className="mt-4 space-y-2">
                {domain.items.map((item) => (
                  <li
                    key={item}
                    className="flex items-start gap-2 text-sm text-slate-800"
                  >
                    <Icon
                      name="check"
                      className="mt-0.5 h-4 w-4 shrink-0 text-brand-green"
                    />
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

function Platform() {
  return (
    <section id="platform" className="scroll-mt-20 bg-white py-16 sm:py-24">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="Platform"
          title="Everything an innovation ecosystem needs"
        >
          The tools around the posts: protection for your work, structured
          hiring, shared resources and a clear record of who did what.
        </SectionHeading>

        <ul className="mt-12 grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-brand-navy text-white">
                <Icon name={f.icon} />
              </span>
              <h3 className="mt-4 text-base font-semibold text-brand-ink">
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

function How() {
  return (
    <section id="how" className="scroll-mt-20 bg-brand-mist py-16 sm:py-24">
      <div className={CONTAINER}>
        <SectionHeading
          eyebrow="How it works"
          title="From sign-up to collaboration in four steps"
        />
        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, i) => (
            <li
              key={step.title}
              className="rounded-xl border border-slate-200 bg-white p-6"
            >
              <span className="font-heading flex h-9 w-9 items-center justify-center rounded-full bg-brand-orange text-base font-semibold text-brand-ink">
                {i + 1}
              </span>
              <h3 className="mt-4 text-base font-semibold text-brand-ink">
                {step.title}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {step.body}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Trust() {
  return (
    <section className="bg-white py-16 sm:py-24">
      <div className={`${CONTAINER} grid items-center gap-10 lg:grid-cols-2`}>
        <SectionHeading
          eyebrow="Trust and security"
          title="Your account and your work stay protected"
        >
          The server decides who you are and what you can do. Nothing sensitive
          depends on what the browser claims.
        </SectionHeading>
        <ul className="space-y-4">
          {TRUST.map((item) => (
            <li key={item} className="flex items-start gap-3 text-slate-800">
              <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-green text-white">
                <Icon name="check" className="h-4 w-4" />
              </span>
              {item}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function FinalCta() {
  return (
    <section className="bg-brand-ink py-16 sm:py-20">
      <div
        className={`${CONTAINER} flex flex-col items-start justify-between gap-8 md:flex-row md:items-center`}
      >
        <div className="max-w-xl">
          <h2 className="font-heading text-3xl font-semibold text-white text-balance sm:text-4xl">
            Ready to put your work in front of the right people?
          </h2>
          <p className="mt-3 text-base text-slate-200">
            Creating an account takes a couple of minutes.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Link
            href="/signup"
            className={`${BTN_BASE} h-12 bg-brand-orange px-6 text-base text-brand-ink hover:bg-orange-400 focus-visible:outline-white`}
          >
            Create your account
          </Link>
          <Link
            href="/login"
            className={`${BTN_BASE} h-12 border border-white/40 px-6 text-base text-white hover:bg-white/10 focus-visible:outline-white`}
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
    <footer className="border-t border-slate-200 bg-white">
      <div
        className={`${CONTAINER} flex flex-col gap-4 py-8 text-sm text-slate-600 sm:flex-row sm:items-center sm:justify-between`}
      >
        <p>
          <span className="font-semibold text-brand-ink">IIHUB</span> &ndash;
          Indian Innovators Hub
        </p>
        <nav aria-label="Footer" className="flex gap-6">
          <Link
            href="/login"
            className={`rounded hover:text-brand-navy ${FOCUS}`}
          >
            Log in
          </Link>
          <Link
            href="/signup"
            className={`rounded hover:text-brand-navy ${FOCUS}`}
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
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-white focus:px-4 focus:py-2 focus:text-brand-ink"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">
        <Hero />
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
