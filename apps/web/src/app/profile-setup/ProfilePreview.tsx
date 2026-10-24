/**
 * The live "member card" on the left of the profile setup page. A rich navy
 * card that fills in as the person types, with a strength panel at the bottom.
 */

import type { PreviewEntry } from '@/lib/profile/entries';

export interface ProfilePreviewProps {
  initials: string;
  photoUrl: string | null;
  username: string;
  location: string;
  about: string;
  personas: string[];
  /** One short line per entry, for example "B.Tech · Anna University". */
  education: PreviewEntry[];
  experience: PreviewEntry[];
  skills: string[];
  /** Language names only. */
  languages: string[];
  hasLinkedin: boolean;
  hasPortfolio: boolean;
  /** One entry per completeness item, in the order shown to the person. */
  checklist: { label: string; done: boolean }[];
}

const RING_RADIUS = 26;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Words for how far along the profile is. */
function strengthLabel(percent: number): string {
  if (percent === 100) return 'All set';
  if (percent >= 60) return 'Looking strong';
  if (percent >= 25) return 'Taking shape';
  return 'Just getting started';
}

const SECTION_LABEL =
  'text-[11px] font-bold uppercase tracking-[0.14em] text-white/60';

/** How many entries the preview lists before it says "+N more". */
const PREVIEW_ENTRIES = 3;

/**
 * Education or work in the preview: each entry is its title with the years on
 * the right, and the institution or company in smaller type underneath.
 */
function EntryList({
  label,
  items,
  placeholder,
}: {
  label: string;
  items: PreviewEntry[];
  placeholder: string;
}) {
  const shown = items.slice(0, PREVIEW_ENTRIES);
  const hidden = items.length - shown.length;
  return (
    <section>
      <p className={SECTION_LABEL}>{label}</p>
      {items.length > 0 ? (
        <ul className="mt-1.5 space-y-2.5">
          {shown.map((item, index) => (
            <li key={index} className="min-w-0">
              <p className="flex items-baseline justify-between gap-3 text-sm font-semibold text-white">
                <span className="min-w-0 truncate">{item.title}</span>
                {item.years ? (
                  <span className="shrink-0 text-xs font-medium tabular-nums text-white/70">
                    {item.years}
                  </span>
                ) : null}
              </p>
              {item.org ? (
                <p className="mt-0.5 truncate text-[11px] leading-4 text-white/60">{item.org}</p>
              ) : null}
            </li>
          ))}
          {hidden > 0 ? (
            <li className="text-[11px] font-semibold text-white/70">+{hidden} more</li>
          ) : null}
        </ul>
      ) : (
        <p className="mt-1.5">
          <span className="rounded-lg border border-dashed border-white/30 px-2.5 py-1 text-xs text-white/60">
            {placeholder}
          </span>
        </p>
      )}
    </section>
  );
}

export default function ProfilePreview({
  initials,
  photoUrl,
  username,
  location,
  about,
  personas,
  education,
  experience,
  skills,
  languages,
  hasLinkedin,
  hasPortfolio,
  checklist,
}: ProfilePreviewProps) {
  const done = checklist.filter((item) => item.done).length;
  const percent = Math.round((done / checklist.length) * 100);
  const complete = done === checklist.length;

  return (
    <aside
      aria-label="Profile preview"
      className="relative hidden min-h-0 flex-col overflow-hidden rounded-3xl bg-[linear-gradient(160deg,#2f6fe4_0%,#2259c9_50%,#1b4cb0_100%)] text-white shadow-[0_30px_70px_-25px_rgba(27,76,176,0.6)] ring-1 ring-white/15 lg:flex"
    >
      <style>{`
        @keyframes pp-glow { 0%, 100% { opacity: 0.55; transform: scale(1); } 50% { opacity: 0.95; transform: scale(1.08); } }
        @keyframes pp-pop { 0% { transform: scale(0.6); opacity: 0; } 70% { transform: scale(1.12); } 100% { transform: scale(1); opacity: 1; } }
        .pp-glow { animation: pp-glow 7s ease-in-out infinite; }
        .pp-pop { animation: pp-pop 0.45s cubic-bezier(.3,1.4,.5,1) both; }
        @media (prefers-reduced-motion: reduce) { .pp-glow, .pp-pop { animation: none; } }
      `}</style>

      {/* decoration: a warm glow and a light glow */}
      <div
        aria-hidden="true"
        className="pp-glow pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,rgba(255,122,26,0.55),transparent)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[radial-gradient(closest-side,rgba(147,197,253,0.45),transparent)]"
      />

      <div className="relative flex min-h-0 flex-1 flex-col p-5">
        {/* ------------------------------------------------ top row */}
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white/80">
            <span className="flex items-center rounded-md bg-white/15 px-1.5 py-0.5 text-[10px] font-black ring-1 ring-white/20">
              <span className="text-[#FF9933]">I</span>
              <span className="text-white">2</span>
              <span className="text-[#34c46a]">H</span>
            </span>
            Member card
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              complete
                ? 'bg-emerald-400 text-emerald-950'
                : 'bg-white/15 text-white ring-1 ring-white/25'
            }`}
          >
            {complete ? 'Profile complete' : 'New member'}
          </span>
        </div>

        {/* ------------------------------------------------ identity */}
        <div className="mt-5 flex items-center gap-4">
          <span className="relative inline-flex shrink-0">
            <span
              role="img"
              aria-label="Profile picture"
              className="flex h-[5.5rem] w-[5.5rem] items-center justify-center overflow-hidden rounded-3xl bg-gradient-to-br from-[#6a9bf5] to-[#2259c9] text-3xl font-bold text-white shadow-xl shadow-black/30 ring-4 ring-white/20"
            >
              {photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                initials
              )}
            </span>
            <span
              aria-hidden="true"
              title="Email verified"
              className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-400 text-emerald-950 ring-4 ring-[#2259c9]"
            >
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5" fill="currentColor">
                <path d="M8.2 13.4 4.8 10l1.2-1.2 2.2 2.2 5.8-5.8L15.2 6.4l-7 7z" />
              </svg>
            </span>
          </span>

          <div className="min-w-0">
            <p className="truncate font-heading text-xl font-extrabold leading-tight tracking-tight">
              {username ? (
                `@${username}`
              ) : (
                <span className="text-white/45">@your.username</span>
              )}
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-white/80">
              <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-white/60" fill="currentColor" aria-hidden="true">
                <path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" />
              </svg>
              <span className="truncate">
                {location || <span className="text-white/45">Add your location</span>}
              </span>
            </p>
            <p className="mt-1 flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <svg viewBox="0 0 20 20" className="h-3.5 w-3.5 shrink-0" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" clipRule="evenodd" d="M10 1.5 3 4.2v4.6c0 4.2 2.9 7.9 7 9.2 4.1-1.3 7-5 7-9.2V4.2l-7-2.7zm3.3 6.2a.75.75 0 0 1 0 1.06l-3.5 3.5a.75.75 0 0 1-1.06 0L7 10.5a.75.75 0 1 1 1.06-1.06l1.2 1.2 2.97-2.94a.75.75 0 0 1 1.07 0z" />
              </svg>
              Email verified
            </p>
          </div>
        </div>

        {/* ------------------------------------------------ details */}
        <div className="mt-5 min-h-0 flex-1 space-y-4 overflow-y-auto pr-1 [scrollbar-width:none]">
          <section className="rounded-2xl bg-white/[0.08] p-3.5 ring-1 ring-white/10">
            <p className={SECTION_LABEL}>About</p>
            {about ? (
              <p className="mt-1.5 line-clamp-4 text-sm leading-relaxed text-white/90">
                {about}
              </p>
            ) : (
              /* a skeleton, so an empty card still looks designed */
              <div className="mt-2.5 space-y-2" aria-label="Your introduction will appear here">
                <span className="block h-2 w-full rounded-full bg-white/15" />
                <span className="block h-2 w-5/6 rounded-full bg-white/15" />
                <span className="block h-2 w-2/3 rounded-full bg-white/15" />
              </div>
            )}
          </section>

          <section>
            <p className={SECTION_LABEL}>I am a</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {personas.length > 0 ? (
                personas.map((persona) => (
                  <span
                    key={persona}
                    className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/20"
                  >
                    {persona}
                  </span>
                ))
              ) : (
                <span className="rounded-lg border border-dashed border-white/30 px-2.5 py-1 text-xs text-white/60">
                  Pick your personas
                </span>
              )}
            </div>
          </section>

          <EntryList
            label="Education"
            items={education}
            placeholder="Add your education"
          />
          <EntryList
            label="Work"
            items={experience}
            placeholder="Add your work experience"
          />

          <section>
            <p className={SECTION_LABEL}>Skills</p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {skills.length > 0 ? (
                <>
                  {skills.slice(0, 5).map((skill) => (
                    <span
                      key={skill}
                      className="rounded-lg border border-white/25 px-2.5 py-1 text-xs font-medium text-white/90"
                    >
                      {skill}
                    </span>
                  ))}
                  {skills.length > 5 ? (
                    <span className="px-1 py-1 text-xs font-medium text-white/70">
                      +{skills.length - 5} more
                    </span>
                  ) : null}
                </>
              ) : (
                <span className="rounded-lg border border-dashed border-white/30 px-2.5 py-1 text-xs text-white/60">
                  Add your skills
                </span>
              )}
            </div>
          </section>

          {languages.length > 0 ? (
            <section>
              <p className={SECTION_LABEL}>Languages</p>
              <p className="mt-1 text-sm font-medium text-white/95">
                {languages.slice(0, 3).join(", ")}
                {languages.length > 3 ? ` +${languages.length - 3}` : ""}
              </p>
            </section>
          ) : null}

          {hasLinkedin || hasPortfolio ? (
            <section>
              <p className={SECTION_LABEL}>Links</p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {hasLinkedin ? (
                  <span className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/20">
                    LinkedIn
                  </span>
                ) : null}
                {hasPortfolio ? (
                  <span className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-white/20">
                    Portfolio
                  </span>
                ) : null}
              </div>
            </section>
          ) : null}
        </div>

        {/* ------------------------------------------------ strength */}
        <div className="mt-4 shrink-0 rounded-2xl bg-white/10 p-3.5 ring-1 ring-white/15 backdrop-blur">
          <div className="flex items-center gap-3.5">
            <svg
              viewBox="0 0 64 64"
              className={`h-14 w-14 shrink-0 ${complete ? 'pp-pop drop-shadow-[0_0_10px_rgba(52,211,153,0.6)]' : ''}`}
              role="img"
              aria-label={`Profile ${percent}% complete`}
            >
              <circle cx="32" cy="32" r={RING_RADIUS} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="7" />
              <circle
                cx="32"
                cy="32"
                r={RING_RADIUS}
                fill="none"
                stroke={complete ? '#34d399' : 'url(#pp-grad)'}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={RING_CIRCUMFERENCE}
                strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
                transform="rotate(-90 32 32)"
                style={{ transition: 'stroke-dashoffset 0.5s ease' }}
              />
              <text x="32" y="36" textAnchor="middle" className="fill-white text-[14px] font-bold">
                {percent}%
              </text>
              <defs>
                <linearGradient id="pp-grad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0" stopColor="#ffb066" />
                  <stop offset="1" stopColor="#ff7a1a" />
                </linearGradient>
              </defs>
            </svg>

            <div className="min-w-0">
              <p className="text-sm font-bold">{strengthLabel(percent)}</p>
              <p className="text-xs text-white/75">
                {done} of {checklist.length} sections done
              </p>
            </div>
          </div>

          {/* the sections as pills: lit when done */}
          <ul className="mt-3 flex flex-wrap gap-1.5 [@media(max-height:780px)]:hidden">
            {checklist.map((item) => (
              <li
                key={item.label}
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                  item.done
                    ? 'bg-emerald-400/20 text-emerald-200 ring-1 ring-emerald-300/40'
                    : 'bg-white/5 text-white/65 ring-1 ring-white/15'
                }`}
              >
                {item.done ? (
                  <svg viewBox="0 0 20 20" className="h-3 w-3 shrink-0" fill="currentColor" aria-hidden="true">
                    <path d="M8.2 13.4 4.8 10l1.2-1.2 2.2 2.2 5.8-5.8L15.2 6.4l-7 7z" />
                  </svg>
                ) : (
                  <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-white/40" />
                )}
                {item.label}
                <span className="sr-only">{item.done ? '(done)' : '(to do)'}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </aside>
  );
}
